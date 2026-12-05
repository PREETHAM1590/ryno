import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M, mesh, bake } from '../kit.js';

// Shared sculpting helpers for the bike and the three-wheeler: lofted bodywork, mudguards,
// springs, wheels and a handful of procedural textures. Everything faces +X, wheels sit on y = 0.

const Y = new THREE.Vector3(0, 1, 0);
const V = (p) => new THREE.Vector3(...p);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/* ---------- Materials ---------- */

const std = (o) => new THREE.MeshStandardMaterial(o);

function wireTexture() {
  const [c, ctx] = canvas(64, 64);
  ctx.strokeStyle = '#2b2d30';
  ctx.lineWidth = 6;
  ctx.strokeRect(-2, -2, 68, 68);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function dialTexture(kind) {
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = '#0d0e10';
  ctx.fillRect(0, 0, 128, 128);
  ctx.translate(64, 64);
  ctx.strokeStyle = '#e8e8e4';
  ctx.fillStyle = '#e8e8e4';
  ctx.lineWidth = 3;
  const steps = kind === 'speed' ? 12 : 4;
  const a0 = Math.PI * 0.8;
  const span = Math.PI * 1.4;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (span * i) / steps;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 44, Math.sin(a) * 44);
    ctx.lineTo(Math.cos(a) * 56, Math.sin(a) * 56);
    ctx.stroke();
  }
  ctx.strokeStyle = '#e8420f';
  ctx.lineWidth = 4;
  const na = a0 + span * (kind === 'speed' ? 0.28 : 0.7);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(na) * 40, Math.sin(na) * 40);
  ctx.stroke();
  ctx.fillStyle = '#c8c8c4';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const L = {
  alloy: std({ color: 0xb4b8bb, roughness: 0.42, metalness: 0.85 }),
  castDark: std({ color: 0x2a2c2f, roughness: 0.5, metalness: 0.55 }),
  gaiter: std({ color: 0x111112, roughness: 0.95 }),
  grip: std({ color: 0x0d0d0e, roughness: 1 }),
  mesh: std({ map: wireTexture(), transparent: true, alphaTest: 0.35, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }),
  dialSpeed: std({ map: dialTexture('speed'), roughness: 0.3, emissive: 0x222222 }),
  dialFuel: std({ map: dialTexture('fuel'), roughness: 0.3, emissive: 0x222222 }),
  dash: std({ color: 0x3a3c40, roughness: 0.75, side: THREE.DoubleSide }),
  mat: std({ color: 0x232426, roughness: 1, side: THREE.DoubleSide }),
};

/* ---------- Primitives ---------- */

/** Thin straight cylinder between two points: wires, spokes, stays. */
export function rod(a, b, r, mat, seg = 6) {
  const va = V(a);
  const d = V(b).sub(va);
  const m = mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), mat);
  m.position.copy(va).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(Y, d.normalize());
  return m;
}

/** Coil spring around the axis a to b. */
export function spring(a, b, coilR, wireR, turns, mat) {
  const va = V(a);
  const axis = V(b).sub(va);
  const len = axis.length();
  axis.normalize();
  const u = new THREE.Vector3(0, 0, 1).cross(axis).normalize();
  if (u.lengthSq() < 0.5) u.set(1, 0, 0);
  const v = axis.clone().cross(u);
  class Helix extends THREE.Curve {
    getPoint(t, out = new THREE.Vector3()) {
      const ang = t * turns * Math.PI * 2;
      return out.copy(va).addScaledVector(axis, t * len).addScaledVector(u, Math.cos(ang) * coilR).addScaledVector(v, Math.sin(ang) * coilR);
    }
  }
  return mesh(new THREE.TubeGeometry(new Helix(), Math.round(turns * 12), wireR, 5, false), mat);
}

/** Solid of revolution. profile is [radius, along-axis] pairs; axis is the world axis it spins about. */
export function spin(profile, mat, x = 0, y = 0, z = 0, axis = 'z', seg = 32, phi = [0, Math.PI * 2]) {
  const geo = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg, phi[0], phi[1]);
  if (axis === 'z') geo.rotateX(Math.PI / 2);
  if (axis === 'x') geo.rotateZ(-Math.PI / 2);
  return mesh(geo, mat, x, y, z);
}

/** Parametric surface: fn(u, v) with u, v in 0..1 returns [x, y, z]. */
export function surf(fn, nu, nv, mat, flip = false) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      pos.push(...fn(i / nu, j / nv));
      uv.push(i / nu, j / nv);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      if (flip) idx.push(a, d, b, a, c, d);
      else idx.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return mesh(geo, mat);
}

/** Curved mudguard hugging a wheel centred at (x, y, z). Angles run from straight down (0) round the front (π/2) over the top (π). */
export function guard({ r, a0, a1, half, gap = 0.02, lift = 0.02, mat, x = 0, y = 0, z = 0, seg = 28 }) {
  const prof = [];
  for (let j = 0; j <= 10; j++) {
    const u = -1 + (2 * j) / 10;
    prof.push([r + gap + lift * (1 - u * u), u * half]);
  }
  return spin(prof, mat, x, y, z, 'z', seg, [a0, a1 - a0]);
}

/* ---------- Lofted bodywork ---------- */

const FIELDS = ['y', 'z', 'w', 'top', 'bot', 'n', 'th', 'tuck'];

function defaults(k) {
  return { y: 0, z: 0, w: 0.1, top: 0.1, bot: k.top ?? 0.1, n: 2.4, th: 0.03, tuck: 0, ...k };
}

function cr(a, b, c, d, t) {
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
}

function expand(rawKeys, steps) {
  const keys = rawKeys.map(defaults);
  const n = keys.length;
  const k = (i) => keys[Math.max(0, Math.min(n - 1, i))];
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const sec = { x: k(i).x + (k(i + 1).x - k(i).x) * t };
      for (const f of FIELDS) sec[f] = cr(k(i - 1)[f], k(i)[f], k(i + 1)[f], k(i + 2)[f], t);
      out.push(sec);
    }
  }
  out.push({ ...keys[n - 1] });
  return out;
}

const sgnPow = (v, p) => Math.sign(v) * Math.abs(v) ** p;

// Closed superellipse section; n = 2 is an ellipse, higher is squarer.
function ringClosed(s, seg) {
  const pts = [];
  const p = 2 / Math.max(2, s.n);
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    pts.push([s.z + s.w * sgnPow(c, p), s.y + (sn >= 0 ? s.top : s.bot) * sgnPow(sn, p)]);
  }
  return pts;
}

// Open-topped tub: walls up to y + top, rounded floor, with a wall thickness th.
function ringTub(s, seg) {
  const m = Math.max(6, Math.round(seg / 2));
  const p = 2 / Math.max(2, s.n);
  const side = (w, bot, rimY, tuck) => {
    const out = [];
    out.push([-(w - tuck), rimY]);
    out.push([-(w - tuck * 0.4), s.y + (rimY - s.y) * 0.45]);
    for (let i = 0; i <= m; i++) {
      const a = Math.PI + (i / m) * Math.PI;
      out.push([w * sgnPow(Math.cos(a), p), s.y + bot * sgnPow(Math.sin(a), p)]);
    }
    out.push([w - tuck * 0.4, s.y + (rimY - s.y) * 0.45]);
    out.push([w - tuck, rimY]);
    return out;
  };
  const rim = s.y + s.top;
  const outer = side(s.w, s.bot, rim, s.w * s.tuck);
  const inner = side(s.w - s.th, s.bot - s.th, rim, s.w * s.tuck).reverse();
  return [...outer, ...inner].map(([zz, yy]) => [zz + s.z, yy]);
}

function capGeometry(ring, x, dir) {
  const contour = ring.map(([z, y]) => new THREE.Vector2(z, y));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  ring.forEach(([z, y]) => { pos.push(x, y, z); nor.push(dir, 0, 0); uv.push(0, 0); });
  for (const [a, b, c] of tris) {
    const ax = ring[b][0] - ring[a][0];
    const ay = ring[b][1] - ring[a][1];
    const bx = ring[c][0] - ring[a][0];
    const by = ring[c][1] - ring[a][1];
    // Winding seen from +x: z to the right of y, so cross(z, y) points along -x.
    const cross = ax * by - ay * bx;
    const facesPlusX = cross < 0;
    if (facesPlusX === (dir > 0)) idx.push(a, b, c);
    else idx.push(a, c, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * Sweep rounded sections along +x. keys are { x, y, z, w, top, bot, n } (half width, half heights
 * above and below the centre y, squareness) and are blended with a spline, so a handful of keys
 * give a smooth tank, nose or fairing. mode 'tub' makes an open-topped channel with wall thickness th.
 */
export function loftGeometry(keys, { steps = 6, seg = 36, mode = 'closed', caps = true } = {}) {
  const secs = expand(keys, steps);
  const rings = secs.map((s) => (mode === 'tub' ? ringTub(s, seg) : ringClosed(s, seg)));
  const N = rings[0].length;
  const pos = [];
  const uv = [];
  rings.forEach((ring, j) => ring.forEach(([z, y], i) => {
    pos.push(secs[j].x, y, z);
    uv.push(i / N, j / (rings.length - 1));
  }));
  const idx = [];
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < N; i++) {
      const i2 = (i + 1) % N;
      const A = j * N + i;
      const B = (j + 1) * N + i;
      const C = (j + 1) * N + i2;
      const D = j * N + i2;
      idx.push(A, B, C, A, C, D);
    }
  }
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  skin.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  skin.setIndex(idx);
  skin.computeVertexNormals();
  if (!caps) return skin;
  const first = capGeometry(rings[0], secs[0].x, -1);
  const last = capGeometry(rings[rings.length - 1], secs[secs.length - 1].x, 1);
  return mergeGeometries([skin, first, last], false);
}

export function loft(keys, mat, opts = {}) {
  return mesh(loftGeometry(keys, opts), mat);
}

/** First surface hit by a ray, for mounting lamps and badges flush on a lofted body. */
export function surfaceAt(obj, origin, dir) {
  obj.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(V(origin), V(dir).normalize(), 0, 20);
  const was = obj.material.side;
  obj.material.side = THREE.DoubleSide;
  const hit = ray.intersectObject(obj, false)[0];
  obj.material.side = was;
  if (!hit) return null;
  return { point: hit.point, normal: hit.face.normal.clone().transformDirection(obj.matrixWorld) };
}

/** Point a +Z facing group along a normal. */
export function aim(obj, normal, up = Y) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  obj.quaternion.copy(q);
  obj.userData.up = up;
  return obj;
}

/* ---------- Wheels ---------- */

function tyreGeometry(r, w, rimR, n, bulge) {
  const pts = [];
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const u = Math.sin(((i / steps) * 2 - 1) * Math.PI * 0.5 * 0.98);
    const f = (1 - Math.abs(u) ** n) ** (1 / n);
    pts.push([rimR + (r - rimR) * f, u * (w / 2) * (1 + bulge * (1 - f))]);
  }
  const geo = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 64);
  geo.rotateX(Math.PI / 2);
  const uvs = geo.attributes.uv;
  const lugs = Math.round((2 * Math.PI * r) / 0.075);
  for (let i = 0; i < uvs.count; i++) uvs.setX(i, uvs.getX(i) * lugs);
  return geo;
}

function register(g, list, x, z, r) {
  const holder = new THREE.Group();
  holder.position.set(x, r, z);
  if (z < 0) holder.rotation.y = Math.PI;
  holder.add(g);
  holder.userData.dynamic = true;
  list.push({ mesh: g, r, dir: z < 0 ? 1 : -1 });
  return holder;
}

/** 18 inch spoked commuter wheel with a narrow treaded tyre. disc/drum/sprocket choose the hub hardware. */
export function spokedWheel(list, x, z, { r = 0.3, w = 0.08, rimR = 0.228, disc = false, sprocket = false } = {}) {
  const g = new THREE.Group();
  g.add(mesh(tyreGeometry(r, w, rimR, 2.5, 0.12), M.rubber));
  g.add(spin([[rimR + 0.012, -0.034], [rimR + 0.003, -0.029], [rimR - 0.013, -0.02], [rimR - 0.015, 0],
    [rimR - 0.013, 0.02], [rimR + 0.003, 0.029], [rimR + 0.012, 0.034]], M.rim, 0, 0, 0, 'z', 64));
  const flange = 0.034;
  const n = 36;
  for (let k = 0; k < n; k++) {
    const side = k % 2 ? 1 : -1;
    const ah = (k / n) * Math.PI * 2;
    const ar = ah + (k % 4 < 2 ? 1 : -1) * 0.33;
    g.add(rod([Math.cos(ah) * flange, Math.sin(ah) * flange, side * 0.032],
      [Math.cos(ar) * (rimR - 0.012), Math.sin(ar) * (rimR - 0.012), side * 0.004], 0.0017, M.steel, 4));
  }
  // Hub barrel with flanges, cast drum on one side and the disc or sprocket on the other.
  g.add(spin([[0.02, -0.052], [0.04, -0.047], [0.04, -0.03], [0.022, -0.022], [0.022, 0.022], [0.04, 0.03], [0.04, 0.047], [0.02, 0.052]], L.alloy, 0, 0, 0, 'z', 24));
  g.add(spin([[0, 0.06], [0.012, 0.063], [0.014, 0.075], [0, 0.075]], M.chrome, 0, 0, 0, 'z', 12));
  g.add(spin([[0, -0.06], [0.012, -0.063], [0.014, -0.075], [0, -0.075]], M.chrome, 0, 0, 0, 'z', 12));
  if (disc) {
    g.add(spin([[0.07, 0.04], [0.125, 0.04], [0.125, 0.045], [0.07, 0.045]], M.steel, 0, 0, 0, 'z', 48));
    g.add(spin([[0.04, 0.04], [0.07, 0.04], [0.07, 0.048], [0.04, 0.048]], L.castDark, 0, 0, 0, 'z', 24));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.add(mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.007, 8).rotateX(Math.PI / 2), L.castDark,
        Math.cos(a) * 0.098, Math.sin(a) * 0.098, 0.0425));
    }
    g.add(spin([[0.04, -0.03], [0.07, -0.043], [0.074, -0.06], [0.04, -0.062]], L.alloy, 0, 0, 0, 'z', 28));
  } else {
    // Drum brake: tapered cast barrel with a rolled edge.
    for (const s of [-1, 1]) {
      const h = s * 0.06;
      g.add(spin([[0.04, h * 0.5], [0.074, h * 0.9], [0.078, h * 1.1], [0.078, h * 1.5], [0.07, h * 1.7], [0.0, h * 1.7]],
        s > 0 ? L.alloy : L.castDark, 0, 0, 0, 'z', 36));
    }
  }
  if (sprocket) {
    const teeth = 42;
    const geo = new THREE.CylinderGeometry(0.1, 0.1, 0.006, teeth).rotateX(Math.PI / 2);
    g.add(mesh(geo, M.steel, 0, 0, -0.043));
    g.add(spin([[0.045, -0.04], [0.09, -0.04], [0.09, -0.047], [0.045, -0.047]], L.castDark, 0, 0, 0, 'z', 36));
  }
  bake(g);
  return register(g, list, x, z, r);
}

/** Small 10 inch pressed-steel wheel with four lug nuts and a bulgy treaded tyre. */
export function steelWheel(list, x, z, { r = 0.235, w = 0.125, rimR = 0.135, hub = 'out' } = {}) {
  const g = new THREE.Group();
  g.add(mesh(tyreGeometry(r, w, rimR, 2.2, 0.1), M.rubber));
  const hz = hub === 'out' ? 0.034 : -0.02;
  g.add(spin([[rimR + 0.012, 0.05], [rimR + 0.004, 0.042], [rimR - 0.006, 0.03], [rimR - 0.014, 0.01], [rimR - 0.014, -0.032], [rimR + 0.008, -0.052]],
    M.rim, 0, 0, 0, 'z', 48));
  g.add(spin([[rimR - 0.012, 0.028], [rimR * 0.72, hz - 0.004], [rimR * 0.42, hz], [rimR * 0.3, hz + 0.012], [0, hz + 0.012]], M.rim, 0, 0, 0, 'z', 40));
  g.add(spin([[0.0, -0.0], [rimR * 0.5, -0.01], [rimR - 0.012, -0.02], [rimR - 0.012, -0.03], [0, -0.03]], M.chassis, 0, 0, 0, 'z', 24));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const nut = mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.02, 6).rotateX(Math.PI / 2), M.steel,
      Math.cos(a) * rimR * 0.44, Math.sin(a) * rimR * 0.44, hz + 0.018);
    g.add(nut);
    const b = a + Math.PI / 4;
    const slot = mesh(new THREE.CircleGeometry(0.014, 12), M.chassis, Math.cos(b) * rimR * 0.66, Math.sin(b) * rimR * 0.66, hz + 0.0005 + (0.028 - hz) * 0.15);
    slot.scale.set(1, 1.6, 1);
    slot.rotation.z = b - Math.PI / 2;
    slot.castShadow = false;
    g.add(slot);
  }
  g.add(spin([[0, hz + 0.036], [0.022, hz + 0.03], [0.034, hz + 0.014], [0.034, hz + 0.008], [0, hz + 0.008]], M.steel, 0, 0, 0, 'z', 20));
  bake(g);
  return register(g, list, x, z, r);
}

/* ---------- Trike body details ---------- */

/** Pressed steel drop-side panel lying along X from its hinge line at y = 0, with swage beads, hinges and rolled top. */
export function ribbedPanel(length, height, mat = M.paint, { thick = 0.022 } = {}) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(length, height, thick);
  g.add(mesh(geo, mat, 0, height / 2, 0));
  const top = mesh(new THREE.CylinderGeometry(0.017, 0.017, length, 10).rotateZ(Math.PI / 2), mat, 0, height - 0.005, 0);
  g.add(top);
  g.add(mesh(new THREE.BoxGeometry(length, 0.036, thick + 0.016), mat, 0, 0.018, 0));
  const nv = Math.max(3, Math.round(length / 0.34));
  for (let i = 1; i < nv; i++) {
    const px = -length / 2 + (length * i) / nv;
    g.add(mesh(new THREE.BoxGeometry(0.06, height - 0.1, thick + 0.026), mat, px, height / 2 - 0.005, 0));
    g.add(mesh(new THREE.BoxGeometry(0.024, height - 0.13, thick + 0.046), mat, px, height / 2 - 0.005, 0));
  }
  for (const y of [0.34, 0.56, 0.78]) {
    g.add(mesh(new THREE.BoxGeometry(length - 0.06, 0.022, thick + 0.024), mat, 0, y * height, 0));
  }
  return g;
}

export { bake };
