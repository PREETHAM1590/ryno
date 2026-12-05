import * as THREE from 'three';
import { M, mesh, box, cyl, sphere, outline, bake } from '../kit.js';

// Shared parts for the mini truck and the container truck: a lofted cab hull with real
// window openings, swept bumpers and arches, pressed panels, lamps, mirrors and wheels.
// Vehicles face +X, +Z is the right-hand side, units are metres.

const std = (o) => new THREE.MeshStandardMaterial(o);
const phys = (o) => new THREE.MeshPhysicalMaterial(o);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const P = {
  plastic: std({ color: 0x1d1e20, roughness: 0.74 }),
  seal: std({ color: 0x0b0c0d, roughness: 0.9 }),
  lensClear: phys({
    color: 0xd6e2e8, transparent: true, opacity: 0.16, roughness: 0.05, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide,
  }),
  wheel: std({ color: 0xaeb2b6, roughness: 0.44, metalness: 0.7 }),
  mirrorGlass: std({ color: 0xcfd8de, roughness: 0.04, metalness: 1 }),
  bulb: std({ color: 0xfff7dc, roughness: 0.3, emissive: 0xfff0b8, emissiveIntensity: 0.35 }),
  galv: std({ color: 0x9aa0a4, roughness: 0.55, metalness: 0.75 }),
  alu: std({ color: 0xcfd3d6, roughness: 0.4, metalness: 0.8 }),
  dark: std({ color: 0x101112, roughness: 0.8, metalness: 0.2 }),
  amberLens: phys({ color: 0xff9a1a, roughness: 0.2, clearcoat: 0.8, emissive: 0xff7a00, emissiveIntensity: 0.12 }),
  redLens: phys({ color: 0xb01010, roughness: 0.2, clearcoat: 0.8, emissive: 0xff2010, emissiveIntensity: 0.1 }),
};

/* ---------- Maths ---------- */

/** Monotone cubic through [x, value] keys: smooth without overshoot. */
export function curve(keys) {
  const n = keys.length;
  const xs = keys.map((k) => k[0]);
  const ys = keys.map((k) => k[1]);
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = new Array(n);
  m[0] = d[0] ?? 0;
  m[n - 1] = d[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function withUv(geo) {
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  return geo;
}

/** Flip triangle winding when the normal at a probe vertex points into the solid. */
function orient(geo, probe, centre) {
  geo.computeVertexNormals();
  const n = geo.attributes.normal;
  const p = geo.attributes.position;
  const out = V(p.getX(probe) - centre.x, p.getY(probe) - centre.y, p.getZ(probe) - centre.z);
  if (out.dot(V(n.getX(probe), n.getY(probe), n.getZ(probe))) < 0) {
    const idx = geo.index.array;
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    geo.index.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return geo;
}

/* ---------- Profiles and sweeps ---------- */

export function rrect(w, h, r, n = 4) {
  const pts = [];
  const cx = w / 2 - r;
  const cy = h / 2 - r;
  [[cx, cy, 0], [-cx, cy, 0.5], [-cx, -cy, 1], [cx, -cy, 1.5]].forEach(([x, y, q]) => {
    for (let i = 0; i <= n; i++) {
      const a = (q + i / n * 0.5) * Math.PI;
      pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
  });
  return pts;
}

export function ellipseProfile(a, b, n = 16) {
  return Array.from({ length: n }, (_, i) => [a * Math.cos((i / n) * Math.PI * 2), b * Math.sin((i / n) * Math.PI * 2)]);
}

/**
 * Sweep a closed 2D profile ([across, up] pairs) along a 3D path. up picks the frame; the
 * profile's first axis points to the left of travel as seen with that up.
 */
export function sweep(profile, path, mat, { up = [0, 1, 0], closed = false, scale } = {}) {
  const n = path.length;
  const m = profile.length;
  const pts = path.map((p) => V(...p));
  const upv = V(...up);
  const pos = [];
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
    const b = pts[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)];
    const T = a.clone().sub(b).normalize();
    const N = upv.clone().cross(T).normalize();
    const B = T.clone().cross(N);
    const s = scale ? scale(i / (n - 1)) : 1;
    for (const [u, v] of profile) pos.push(pts[i].x + (N.x * u + B.x * v) * s, pts[i].y + (N.y * u + B.y * v) * s, pts[i].z + (N.z * u + B.z * v) * s);
  }
  const idx = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const i2 = (i + 1) % n;
    for (let j = 0; j < m; j++) {
      const j2 = (j + 1) % m;
      const a = i * m + j;
      const b = i * m + j2;
      const c = i2 * m + j;
      const d = i2 * m + j2;
      idx.push(a, c, b, b, c, d);
    }
  }
  let extra = 0;
  const caps = [];
  if (!closed) {
    for (const i of [0, n - 1]) {
      const centre = pts[i];
      pos.push(centre.x, centre.y, centre.z);
      const c = n * m + extra++;
      caps.push([i, c]);
      for (let j = 0; j < m; j++) {
        const a = i * m + j;
        const b = i * m + ((j + 1) % m);
        if (i === 0) idx.push(a, b, c);
        else idx.push(a, c, b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  withUv(geo);
  const mid = Math.floor(n / 2);
  const centre = V(0, 0, 0);
  for (let j = 0; j < m; j++) centre.add(V(pos[(mid * m + j) * 3], pos[(mid * m + j) * 3 + 1], pos[(mid * m + j) * 3 + 2]));
  centre.divideScalar(m);
  orient(geo, mid * m, centre);
  return mesh(geo, mat);
}

/** Pressed sheet with trapezoid flutes, lying in the XY plane with its base at y = 0. */
export function corrugated({ length, height, pitch = 0.12, depth = 0.012, mat = M.paint, flip = false }) {
  const nf = Math.max(1, Math.round(length / pitch));
  const seg = 8;
  const nx = nf * seg;
  const pos = [];
  const uv = [];
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i <= nx; i++) {
      const t = (i / seg) % 1;
      const s = Math.max(-1, Math.min(1, Math.sin(t * Math.PI * 2) * 2.4)) * 0.5 + 0.5;
      pos.push(-length / 2 + (length * i) / nx, r * height, s * depth * (flip ? -1 : 1));
      uv.push(i / nx, r);
    }
  }
  const idx = [];
  for (let i = 0; i < nx; i++) {
    const a = i;
    const b = i + 1;
    const c = nx + 1 + i;
    const d = nx + 2 + i;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return mesh(geo, mat);
}

/* ---------- Lofted cab hull ---------- */

function fillet(p0, p1, p2, r, n) {
  const d1 = [p0[0] - p1[0], p0[1] - p1[1]];
  const d2 = [p2[0] - p1[0], p2[1] - p1[1]];
  const l1 = Math.hypot(...d1) || 1e-6;
  const l2 = Math.hypot(...d2) || 1e-6;
  const rr = Math.min(r, l1 * 0.45, l2 * 0.45);
  const a = [p1[0] + (d1[0] / l1) * rr, p1[1] + (d1[1] / l1) * rr];
  const b = [p1[0] + (d2[0] / l2) * rr, p1[1] + (d2[1] / l2) * rr];
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * p1[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p1[1] + t * t * b[1]]);
  }
  return out;
}

function halfRing(p, C) {
  const A = [0, p.y0];
  const B = [p.w0, p.y0];
  const Cc = [p.ws, p.ys];
  const D = [p.w1, p.y1];
  const E = [0, p.yc];
  const fB = fillet(A, B, Cc, p.rb, C.b);
  const fC = fillet(B, Cc, D, p.rs, C.c);
  const fD = fillet(Cc, D, E, p.r1, C.d);
  const pts = [A];
  const mark = {};
  const line = (a, b, n) => { for (let k = 1; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); };
  line(A, fB[0], C.ab);
  mark.B0 = pts.length; pts.push(...fB); mark.B1 = pts.length - 1;
  line(fB[fB.length - 1], fC[0], C.bc);
  mark.C0 = pts.length; pts.push(...fC); mark.C1 = pts.length - 1;
  line(fC[fC.length - 1], fD[0], C.cd);
  mark.D0 = pts.length; pts.push(...fD); mark.D1 = pts.length - 1;
  const [zd, yd] = fD[fD.length - 1];
  for (let k = 1; k <= C.de; k++) {
    const z = zd * (1 - k / C.de);
    pts.push([z, yd + (p.yc - yd) * (1 - (z / zd) ** 2)]);
  }
  mark.E = pts.length - 1;
  return { pts, mark };
}

/**
 * Loft a hollow cab shell from section parameters keyed by x. Each key gives the section's
 * bottom y0, belt height ys, roof-edge height y1, crown height yc, half widths w0 (sill),
 * ws (belt) and w1 (roof edge), and corner radii rb, rs, r1. Windows are real openings.
 *   windows: { kind: 'side', poly: [[x, y, r?]...] }  outline in side view, both sides
 *            { kind: 'top',  poly: [[x, z, r?]...] }  outline in plan, over the screen
 *   holes:   (x, y, |z|, half-ring index) => boolean, extra openings such as wheel arches
 */
export function hull({ keys, dx = 0.025, cnt, front = { bulge: 0.025 }, rear = { bulge: 0 }, windows = [], holes = [], mat = M.paint }) {
  const C = { ab: 3, b: 5, bc: 14, c: 4, cd: 20, d: 6, de: 22, ...cnt };
  const props = Object.keys(keys[0]).filter((k) => k !== 'x');
  const fn = {};
  for (const p of props) fn[p] = curve(keys.map((k) => [k.x, k[p]]));
  const xa = keys[0].x;
  const xb = keys[keys.length - 1].x;
  const xs = [xa];
  while (xs[xs.length - 1] < xb - 1e-6) {
    const x = xs[xs.length - 1];
    const x2 = Math.min(xb, x + 0.01);
    const s = Math.max(Math.abs(fn.y1(x2) - fn.y1(x)), Math.abs(fn.y0(x2) - fn.y0(x)), Math.abs(fn.w1(x2) - fn.w1(x))) / (x2 - x);
    xs.push(Math.min(xb, x + dx / (1 + 0.8 * s)));
  }
  const ns = xs.length;
  const rings = xs.map((x) => halfRing(Object.fromEntries(props.map((p) => [p, fn[p](x)])), C));
  const mk = rings[0].mark;
  const Mh = rings[0].pts.length;
  const RL = 2 * Mh - 2;
  const half = (i, j) => (j < Mh ? j : RL - j);
  const K = 5;

  const pos = [];
  const sgn = (j) => (j < Mh ? 1 : -1);
  for (let i = 0; i < ns; i++) {
    for (let j = 0; j < RL; j++) {
      const [z, y] = rings[i].pts[half(i, j)];
      pos.push(xs[i], y, z * sgn(j));
    }
  }
  const stationVert = (i, j) => i * RL + j;
  const capVerts = (i, dir, bulge) => {
    const ys = rings[i].pts.map((q) => q[1]);
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const base = pos.length / 3;
    for (let r = 1; r <= K; r++) {
      const f = 1 - r / (K + 1);
      for (let j = 0; j < RL; j++) {
        const o = stationVert(i, j) * 3;
        pos.push(xs[i] + dir * bulge * (1 - f * f), cy + (pos[o + 1] - cy) * f, pos[o + 2] * f);
      }
    }
    pos.push(xs[i] + dir * bulge, cy, 0);
    return { base, centre: base + K * RL, cy };
  };
  const frontCap = capVerts(ns - 1, 1, front.bulge ?? 0);
  const rearCap = capVerts(0, -1, rear.bulge ?? 0);

  const idx = [];
  const cellsOf = [];
  const ringVert = (cap, i, r, j) => (r === 0 ? stationVert(i, j) : cap.base + (r - 1) * RL + j);
  const quad = (a, b, c, d, rev) => (rev ? idx.push(a, d, c, a, b, d) : idx.push(a, c, d, a, d, b));
  // Skin quads between stations; remember cells that fall inside openings.
  const winPolys = windows.map((w) => ({ ...w, pts: outline(w.poly.map(([a, b, r = 0.03]) => [a, b, r])) }));
  const cellOpen = (i, j) => {
    const j2 = (j + 1) % RL;
    const v = [stationVert(i, j), stationVert(i, j2), stationVert(i + 1, j), stationVert(i + 1, j2)];
    let cx = 0; let cy = 0; let cz = 0;
    for (const q of v) { cx += pos[q * 3]; cy += pos[q * 3 + 1]; cz += pos[q * 3 + 2]; }
    cx /= 4; cy /= 4; cz /= 4;
    const hu = j < Mh - 1 ? j + 0.5 : RL - j - 0.5;
    for (const w of winPolys) {
      if (w.kind === 'side' && hu >= mk.B1 && hu <= mk.D1 + 2 && inPoly(cx, cy, w.pts) && (w.sides ?? [1, -1]).includes(Math.sign(cz))) return w;
      if (w.kind === 'top' && hu >= mk.D0 && inPoly(cx, cz, w.pts)) return w;
    }
    for (const h of holes) if (h(cx, cy, Math.abs(cz), hu)) return 'hole';
    return null;
  };
  for (let i = 0; i < ns - 1; i++) {
    for (let j = 0; j < RL; j++) {
      const open = cellOpen(i, j);
      if (open) { cellsOf.push({ i, j, w: open }); continue; }
      const j2 = (j + 1) % RL;
      quad(stationVert(i, j), stationVert(i, j2), stationVert(i + 1, j), stationVert(i + 1, j2), false);
    }
  }
  for (const [cap, i, rev] of [[frontCap, ns - 1, false], [rearCap, 0, true]]) {
    for (let r = 0; r < K; r++) {
      for (let j = 0; j < RL; j++) {
        const j2 = (j + 1) % RL;
        quad(ringVert(cap, i, r, j), ringVert(cap, i, r, j2), ringVert(cap, i, r + 1, j), ringVert(cap, i, r + 1, j2), rev);
      }
    }
    for (let j = 0; j < RL; j++) {
      const a = ringVert(cap, i, K, j);
      const b = ringVert(cap, i, K, (j + 1) % RL);
      if (rev) idx.push(a, b, cap.centre); else idx.push(a, cap.centre, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  withUv(geo);
  const probe = stationVert(Math.floor(ns / 2), Mh - 1);
  const midY = rings[Math.floor(ns / 2)].pts;
  orient(geo, probe, V(xs[Math.floor(ns / 2)], (midY[0][1] + midY[Mh - 1][1]) / 2, 0));
  const normals = geo.attributes.normal.array;

  const g = new THREE.Group();
  const body = mesh(geo, mat);
  g.add(body);

  /* Surface queries */
  const stationAt = (x) => {
    if (x <= xs[0]) return [0, 0];
    if (x >= xs[ns - 1]) return [ns - 2, 1];
    let lo = 0;
    let hi = ns - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
    return [lo, (x - xs[lo]) / (xs[lo + 1] - xs[lo])];
  };
  const ringPt = (i, h) => {
    const k0 = Math.min(Mh - 1, Math.floor(h));
    const k1 = Math.min(Mh - 1, k0 + 1);
    const f = h - k0;
    const a = rings[i].pts[k0];
    const b = rings[i].pts[k1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  const at = (x, h, s = 1) => {
    const [i, t] = stationAt(x);
    const a = ringPt(i, h);
    const b = ringPt(i + 1, h);
    return V(x, a[1] + (b[1] - a[1]) * t, s * (a[0] + (b[0] - a[0]) * t));
  };
  // Find the half-ring index where a ring crosses a y (side) or z (top) value.
  const hAtY = (i, y) => {
    const p = rings[i].pts;
    for (let k = mk.B1; k < mk.D1 + 3; k++) if ((p[k][1] - y) * (p[k + 1][1] - y) <= 0) return k + (y - p[k][1]) / (p[k + 1][1] - p[k][1] || 1);
    return y < p[mk.B1][1] ? mk.B1 : mk.D1;
  };
  const hAtZ = (i, z) => {
    const p = rings[i].pts;
    for (let k = mk.D0; k < Mh - 1; k++) if ((p[k][0] - z) * (p[k + 1][0] - z) <= 0) return k + (p[k][0] - z) / (p[k][0] - p[k + 1][0] || 1);
    return mk.E;
  };
  const sideAt = (x, y, s = 1) => {
    const [i, t] = stationAt(x);
    const ha = hAtY(i, y);
    const hb = hAtY(i + 1, y);
    const a = at(xs[i], ha, s);
    const b = at(xs[i + 1], hb, s);
    return V(x, y, a.z + (b.z - a.z) * t);
  };
  const topAt = (x, z) => {
    const s = Math.sign(z) || 1;
    const [i, t] = stationAt(x);
    const a = at(xs[i], hAtZ(i, Math.abs(z)), 1);
    const b = at(xs[i + 1], hAtZ(i + 1, Math.abs(z)), 1);
    return V(x, a.y + (b.y - a.y) * t, z);
  };
  const normalOf = (kind, a, b, s = 1) => {
    const d = 0.004;
    if (kind === 'side') {
      const p = sideAt(a, b, s);
      const px = sideAt(a + d, b, s).sub(p);
      const py = sideAt(a, b + d, s).sub(p);
      return px.cross(py).multiplyScalar(s).normalize();
    }
    const p = topAt(a, b);
    const px = topAt(a + d, b).sub(p);
    const pz = topAt(a, b + d).sub(p);
    return pz.cross(px).normalize();
  };
  const pointOn = (kind, a, b, s = 1) => (kind === 'side' ? sideAt(a, b, s) : topAt(a, b));

  /** Flat ribbon hugging the surface along an (a, b) polyline: seals, shut lines, rails. */
  const ribbon = (kind, list, mat2, { width = 0.03, lift = 0.003, closed = false, sides = [1, -1], round = 0 } = {}) => {
    const out = new THREE.Group();
    const pts2 = round ? outline(list.map(([a, b, r = round]) => [a, b, r])).map((q) => [q.x, q.y]) : list;
    for (const s of kind === 'side' ? sides : [1]) {
      const pos2 = [];
      const nrm = [];
      const m = pts2.length;
      const frames = pts2.map(([a, b]) => ({ p: pointOn(kind, a, b, s), n: normalOf(kind, a, b, s) }));
      for (let i = 0; i < m; i++) {
        const prev = frames[closed ? (i - 1 + m) % m : Math.max(0, i - 1)].p;
        const next = frames[closed ? (i + 1) % m : Math.min(m - 1, i + 1)].p;
        const T = next.clone().sub(prev).normalize();
        const side = frames[i].n.clone().cross(T).normalize();
        for (const k of [-1, 1]) {
          const q = frames[i].p.clone().addScaledVector(frames[i].n, lift).addScaledVector(side, (k * width) / 2);
          pos2.push(q.x, q.y, q.z);
          nrm.push(frames[i].n.x, frames[i].n.y, frames[i].n.z);
        }
      }
      const idx2 = [];
      const segs = closed ? m : m - 1;
      for (let i = 0; i < segs; i++) {
        const a = i * 2;
        const b = ((i + 1) % m) * 2;
        idx2.push(a, b, a + 1, a + 1, b, b + 1);
      }
      const geo2 = new THREE.BufferGeometry();
      geo2.setAttribute('position', new THREE.Float32BufferAttribute(pos2, 3));
      geo2.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      geo2.setIndex(idx2);
      withUv(geo2);
      // Make the winding agree with the surface normal.
      const ia = geo2.index.array;
      const pa = geo2.attributes.position;
      const e1 = V(pa.getX(ia[1]) - pa.getX(ia[0]), pa.getY(ia[1]) - pa.getY(ia[0]), pa.getZ(ia[1]) - pa.getZ(ia[0]));
      const e2 = V(pa.getX(ia[2]) - pa.getX(ia[0]), pa.getY(ia[2]) - pa.getY(ia[0]), pa.getZ(ia[2]) - pa.getZ(ia[0]));
      if (e1.cross(e2).dot(frames[0].n) < 0) {
        for (let i = 0; i < ia.length; i += 3) { const t = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = t; }
      }
      const m2 = mesh(geo2, mat2);
      m2.castShadow = false;
      out.add(m2);
    }
    return out;
  };

  // Glass in each opening, a little proud of nothing: sunk behind the surface, plus a rubber seal.
  for (const w of winPolys) {
    const cells = cellsOf.filter((c) => c.w === w);
    if (!cells.length) continue;
    const xsP = w.pts.map((q) => q.x);
    const ysP = w.pts.map((q) => q.y);
    const x0 = Math.min(...xsP);
    const x1 = Math.max(...xsP);
    const y0 = Math.min(...ysP);
    const y1 = Math.max(...ysP);
    const gp = [];
    const gn = [];
    const gu = [];
    const sink = w.sink ?? 0.012;
    for (const { i, j } of cells) {
      const j2 = (j + 1) % RL;
      const vs = [stationVert(i, j), stationVert(i + 1, j), stationVert(i + 1, j2), stationVert(i, j2)];
      const corners = vs.map((q) => {
        const p = V(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]);
        const n = V(normals[q * 3], normals[q * 3 + 1], normals[q * 3 + 2]);
        const uv = w.kind === 'side' ? [(p.x - x0) / (x1 - x0), (p.y - y0) / (y1 - y0)] : [(Math.abs(p.z) * 0 + (p.z - y0)) / (y1 - y0), (p.x - x0) / (x1 - x0)];
        return { p: p.addScaledVector(n, -sink), n, uv };
      });
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const c = corners[k];
        gp.push(c.p.x, c.p.y, c.p.z);
        gn.push(c.n.x, c.n.y, c.n.z);
        gu.push(...c.uv);
      }
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    gg.setAttribute('normal', new THREE.Float32BufferAttribute(gn, 3));
    gg.setAttribute('uv', new THREE.Float32BufferAttribute(gu, 2));
    const glass = mesh(gg, M.glass);
    glass.castShadow = false;
    glass.renderOrder = 2;
    g.add(glass);
    g.add(ribbon(w.kind, w.pts.map((q) => [q.x, q.y]), P.seal, { width: w.seal ?? 0.034, lift: 0.002, closed: true, sides: w.sides ?? [1, -1] }));
  }

  const frontX = (z, y) => {
    const ys = rings[ns - 1].pts.map((q) => q[1]);
    const hy = (Math.max(...ys) - Math.min(...ys)) / 2;
    const hz = Math.max(...rings[ns - 1].pts.map((q) => q[0]));
    const f = Math.min(1, ((Math.abs(z) / hz) ** 4 + (Math.abs(y - frontCap.cy) / hy) ** 4) ** 0.25);
    return xs[ns - 1] + (front.bulge ?? 0) * (1 - f * f);
  };

  return {
    group: g, at, sideAt, topAt, normalOf, ribbon, frontX, anchors: mk, xs, params: (x) => Object.fromEntries(props.map((p) => [p, fn[p](x)])),
    /** Points along the right-hand surface at half-ring index h, for rails and tubes. */
    edgePath: (h, x0 = xa, x1 = xb, n = 24) => Array.from({ length: n + 1 }, (_, k) => { const x = x0 + ((x1 - x0) * k) / n; return at(x, h, 1).toArray(); }),
  };
}

/* ---------- Lamps, mirrors, small hardware ---------- */

/** Headlamp unit facing +x with its face at x = 0: bezel, clear lens, reflector bowl, bulb, indicator. */
export function headlamp({ w = 0.28, h = 0.17, d = 0.1, amberSide = 1, twin = false }) {
  const g = new THREE.Group();
  g.add(box(d, h * 0.96, w * 0.96, P.plastic, -d / 2 - 0.014, 0, 0, Math.min(h, w) * 0.25));
  // Chrome-lined reflector bowls
  const rr = twin ? h * 0.4 : h * 0.47;
  const bowlPts = [[0.0, -d * 0.82], [rr * 0.35, -d * 0.78], [rr * 0.72, -d * 0.55], [rr * 0.97, -d * 0.2], [rr, -0.012]];
  const bowl = new THREE.LatheGeometry(bowlPts.slice().reverse().map(([a, b]) => new THREE.Vector2(a, b)), 24);
  bowl.rotateZ(-Math.PI / 2);
  const centres = twin ? [-w * 0.3, -w * 0.02] : [-w * 0.12];
  for (const c of centres) {
    const cz = c * amberSide;
    const bowlMesh = mesh(bowl, M.lens, 0, 0, cz);
    bowlMesh.scale.set(1, 1, 1.18);
    g.add(bowlMesh);
    g.add(sphere(rr * 0.2, P.bulb, -d * 0.4, 0, cz));
    g.add(cyl(rr * 0.42, 0.014, P.dark, -d * 0.2, 0, cz, 'x', 16));
  }
  // Indicator cell tucked at the outer end
  const iw = twin ? w * 0.2 : w * 0.24;
  g.add(box(d * 0.42, h * 0.6, iw, P.amberLens, -d * 0.28, -h * 0.04, (w / 2 - iw / 2 - w * 0.05) * amberSide, 0.008));
  const ring = rrect(w, h, Math.min(h, w) * 0.3, 5).map(([a, b]) => [-0.004, b, a]);
  g.add(sweep(rrect(0.014, 0.014, 0.005, 2), ring, P.plastic, { up: [1, 0, 0], closed: true }));
  const lens = box(0.012, h * 0.96, w * 0.97, P.lensClear, -0.004, 0, 0, Math.min(h, w) * 0.25);
  lens.renderOrder = 2;
  lens.castShadow = false;
  g.add(lens);
  return g;
}

/** Door mirror on stalks. s = +1 right, -1 left; origin at the door skin, mirror reaches out in z. */
export function doorMirror(s, { reach = 0.2, w = 0.2, h = 0.28, arm = 0.014, drop = 0.1 } = {}) {
  const g = new THREE.Group();
  const bar = (a, b) => {
    const d = V(...b).sub(V(...a));
    const m = mesh(new THREE.CylinderGeometry(arm, arm, d.length(), 8), P.plastic);
    m.position.copy(V(...a).addScaledVector(d, 0.5));
    m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    return m;
  };
  g.add(bar([0, 0.02, 0], [-0.01, 0.02, s * reach]));
  g.add(bar([0, -drop, 0], [-0.01, -drop * 0.55, s * reach * 0.95]));
  g.add(box(0.075, h, w, P.plastic, -0.015, 0, s * (reach + w * 0.44), 0.035));
  const face = box(0.006, h * 0.86, w * 0.84, P.mirrorGlass, -0.058, 0, s * (reach + w * 0.44), 0.01);
  g.add(face);
  return g;
}

export function hex(r, len, mat, x, y, z, axis = 'z') {
  return cyl(r, len, mat, x, y, z, axis, 6);
}

/* ---------- Wheels ---------- */

const tyreCache = new Map();

function tyreGeo(r, w, rimR, flat) {
  const key = `${r}|${w}|${rimR}|${flat}`;
  if (tyreCache.has(key)) return tyreCache.get(key);
  const s = r - rimR;
  const prof = flat
    ? [[rimR, -0.4], [rimR + 0.25 * s, -0.5], [rimR + 0.62 * s, -0.5], [r - 0.07 * s, -0.45], [r, -0.36], [r, 0.36], [r - 0.07 * s, 0.45], [rimR + 0.62 * s, 0.5], [rimR + 0.25 * s, 0.5], [rimR, 0.4]]
    : [[rimR, -0.38], [rimR + 0.3 * s, -0.5], [rimR + 0.7 * s, -0.47], [r - 0.07 * s, -0.33], [r - 0.01 * s, -0.17], [r, 0], [r - 0.01 * s, 0.17], [r - 0.07 * s, 0.33], [rimR + 0.7 * s, 0.47], [rimR + 0.3 * s, 0.5], [rimR, 0.38]];
  const geo = new THREE.LatheGeometry(prof.map(([rad, a]) => new THREE.Vector2(rad, a * w)), 48);
  geo.rotateX(Math.PI / 2);
  const uv = geo.attributes.uv;
  const lugs = Math.round((2 * Math.PI * r) / 0.085);
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * lugs);
  tyreCache.set(key, geo);
  return geo;
}

/**
 * Pressed-steel commercial wheel centred on its axle, spinning about Z, outer face to +Z.
 * hub 'out' = dish proud (front/single), 'in' = recessed (outer dual), 'plain' = inner dual.
 */
export function wheelFour({ r, w, rimR = r * 0.6, studs = 4, boltR = rimR * 0.45, nut = 0.012, hub = 'out', flat = false, slots = 5 }) {
  const g = new THREE.Group();
  g.add(mesh(tyreGeo(r, w, rimR, flat), M.rubber));
  if (hub === 'plain') {
    g.add(cyl(rimR, w * 0.7, M.chassis, 0, 0, 0, 'z', 24));
    bake(g);
    g.userData.radius = r;
    return g;
  }
  const hz = hub === 'out' ? 0.34 * w : -0.2 * w;
  const prof = [
    [rimR * 1.0, 0.42 * w], [rimR * 0.95, 0.36 * w], [rimR * 0.9, 0.3 * w], [rimR * 0.62, 0.24 * w + (hz - 0.24 * w) * 0.25],
    [rimR * 0.5, hz], [rimR * 0.36, hz + 0.02 * w], [rimR * 0.16, hz + 0.05 * w], [0, hz + 0.05 * w],
  ];
  const dish = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 40);
  dish.rotateX(Math.PI / 2);
  g.add(mesh(dish, P.wheel));
  const barrel = new THREE.CylinderGeometry(rimR * 0.985, rimR * 0.985, w * 0.78, 28, 1, true);
  barrel.rotateX(Math.PI / 2);
  g.add(mesh(barrel, M.chassis, 0, 0, -0.04 * w));
  // Raised rim lip, painted and brighter than the dish
  const lip = new THREE.TorusGeometry(rimR * 0.985, w * 0.035, 8, 40);
  const lipMesh = mesh(lip, M.rim, 0, 0, 0.405 * w);
  g.add(lipMesh);
  g.add(mesh(lip, M.rim, 0, 0, -0.38 * w));
  // Centre cap with the nuts around it
  g.add(cyl(rimR * 0.2, 0.012 + 0.03 * w, M.chrome, 0, 0, hz + 0.06 * w, 'z', 20));
  for (let i = 0; i < studs; i++) {
    const a = (i / studs) * Math.PI * 2 + Math.PI / studs;
    g.add(hex(nut, 0.02, M.steel, Math.cos(a) * boltR, Math.sin(a) * boltR, hz + 0.05 * w + 0.01));
    g.add(cyl(nut * 0.45, 0.006, M.black, Math.cos(a) * boltR, Math.sin(a) * boltR, hz + 0.05 * w + 0.021, 'z', 8));
  }
  // Ventilation slots in the dish
  const slope = (0.24 * w - hz) / (rimR * 0.3);
  for (let i = 0; i < slots; i++) {
    const a = ((i + 0.5) / slots) * Math.PI * 2;
    const slot = mesh(new THREE.CircleGeometry(rimR * 0.1, 14), M.trim, Math.cos(a) * rimR * 0.72, Math.sin(a) * rimR * 0.72, hz * 0.4 + 0.24 * w * 0.6 + slope * 0.004 + 0.006);
    slot.scale.set(1, 1.6, 1);
    slot.rotation.z = a + Math.PI / 2;
    slot.castShadow = false;
    g.add(slot);
  }
  bake(g);
  g.userData.radius = r;
  return g;
}

/** Same placement and spin contract as kit addWheels. spec: [x, z, options]. */
export function addWheelsFour(g, list, specs) {
  for (const [x, z, opts] of specs) {
    const spin = wheelFour(opts);
    const holder = new THREE.Group();
    holder.position.set(x, opts.r, z);
    if (z < 0) holder.rotation.y = Math.PI;
    holder.add(spin);
    holder.userData.dynamic = true;
    g.add(holder);
    list.push({ mesh: spin, r: opts.r, dir: z < 0 ? 1 : -1 });
  }
}

/** Arch lip: a half-round tube around a wheel on the body side, as a swept arc. */
export function archLip(cx, cy, r, z, radius, mat = P.plastic, a0 = 0.12, a1 = Math.PI - 0.12, n = 22, tilt = 0) {
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a), z + tilt * Math.sin(a)];
  });
  return sweep(ellipseProfile(radius, radius * 0.7, 10), pts, mat, { up: [0, 0, 1] });
}

/* ---------- Cargo ---------- */

let cartonMat;

function cartonMaterial() {
  if (cartonMat) return cartonMat;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  // Left half: plain board with a "this way up" arrow. Right half: the top, taped along the seam.
  ctx.fillStyle = '#b98a56';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = 'rgba(80,50,20,0.1)';
  for (let y = 4; y < 128; y += 6) ctx.fillRect(0, y, 128, 1);
  ctx.fillStyle = 'rgba(60,35,15,0.55)';
  ctx.beginPath();
  ctx.moveTo(64, 20); ctx.lineTo(80, 42); ctx.lineTo(70, 42); ctx.lineTo(70, 70); ctx.lineTo(58, 70); ctx.lineTo(58, 42); ctx.lineTo(48, 42);
  ctx.fill();
  ctx.fillRect(40, 84, 48, 4);
  ctx.fillStyle = '#d9c9a3';
  ctx.fillRect(128 + 52, 0, 24, 128);
  ctx.fillStyle = 'rgba(60,35,15,0.4)';
  ctx.fillRect(128 + 63, 0, 2, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cartonMat = std({ map: t, roughness: 0.88 });
  return cartonMat;
}

/** Carton as a single draw call: tape lives in the texture and only shows on the top face. */
export function cartonOne(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      const u = uv.getX(k);
      uv.setX(k, f === 2 ? 0.5 + u * 0.5 : u * 0.5);
    }
  }
  const g = new THREE.Group();
  g.add(mesh(geo, cartonMaterial(), 0, h / 2, 0));
  return g;
}

export { sphere, cyl, box };
