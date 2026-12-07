import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BRAND } from '../brand.js';

// Vehicles are built facing +X, with +Z on the vehicle's right (the driver's side in India)
// and the origin on the ground under the centre. Units are metres.

const phys = (o) => new THREE.MeshPhysicalMaterial(o);
const std = (o) => new THREE.MeshStandardMaterial(o);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function texture(c, { repeat = false, color = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/* ---------- Textures ---------- */

// Window glass: clear in the middle with the black ceramic band real windscreens have at the edge.
function glassTexture() {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = 'rgba(8,9,10,1)';
  ctx.fillRect(0, 0, 256, 256);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.roundRect(11, 11, 234, 234, 16);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = 'rgba(28,40,44,0.36)';
  ctx.beginPath();
  ctx.roundRect(11, 11, 234, 234, 16);
  ctx.fill();
  return texture(c);
}

// Tyre tread: circumferential grooves on the crown and lateral lugs on the shoulders.
// v runs across the tyre from bead to bead, u runs around it.
function treadTexture() {
  const [c, ctx] = canvas(64, 256);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 64, 256);
  ctx.fillStyle = '#3c3c3c';
  for (const v of [0.455, 0.5, 0.545]) ctx.fillRect(0, v * 256 - 2, 64, 4);
  for (const [v0, v1] of [[0.33, 0.44], [0.56, 0.67]]) {
    ctx.fillRect(0, v0 * 256, 20, (v1 - v0) * 256);
    ctx.fillRect(34, v0 * 256, 8, (v1 - v0) * 256);
  }
  return texture(c, { repeat: true });
}

function corrugationTexture() {
  const [c, ctx] = canvas(64, 8);
  const g = ctx.createLinearGradient(0, 0, 64, 0);
  g.addColorStop(0, '#808080');
  g.addColorStop(0.18, '#ffffff');
  g.addColorStop(0.5, '#ffffff');
  g.addColorStop(0.68, '#808080');
  g.addColorStop(1, '#808080');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 8);
  return texture(c, { repeat: true, color: false });
}

function chevronTexture() {
  const [c, ctx] = canvas(256, 32);
  ctx.fillStyle = '#f4c20d';
  ctx.fillRect(0, 0, 256, 32);
  ctx.fillStyle = '#c81e12';
  for (let x = -32; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 32);
    ctx.lineTo(x + 16, 32);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 32, 0);
    ctx.fill();
  }
  return texture(c);
}

function fabricTexture(base, speck) {
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = speck;
  ctx.lineWidth = 1;
  for (let i = 0; i < 128; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }
  return texture(c, { repeat: true });
}

const tread = treadTexture();

/* ---------- Materials ---------- */

export const M = {
  // Body colour. Shared by the whole fleet so the paint swatches recolour every vehicle.
  paint: phys({ color: 0xf1efe8, roughness: 0.4, clearcoat: 0.85, clearcoatRoughness: 0.22, side: THREE.DoubleSide }),
  accent: phys({ color: BRAND.accent, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 }),
  deck: std({ color: 0x8d9094, roughness: 0.7, metalness: 0.35 }),
  ply: std({ color: 0xb9966a, roughness: 0.85 }),
  black: std({ color: 0x17181a, roughness: 0.62 }),
  trim: std({ color: 0x232527, roughness: 0.8, side: THREE.DoubleSide }),
  chassis: std({ color: 0x1b1c1e, roughness: 0.55, metalness: 0.35 }),
  rubber: std({ color: 0x1a1a1b, roughness: 0.92, map: tread, bumpMap: tread, bumpScale: 3 }),
  flap: std({ color: 0x151516, roughness: 0.95 }),
  steel: std({ color: 0xc9ccce, roughness: 0.38, metalness: 0.8 }),
  rim: std({ color: 0xd9dadb, roughness: 0.45, metalness: 0.55 }),
  chrome: std({ color: 0xf2f3f4, roughness: 0.08, metalness: 1 }),
  engine: std({ color: 0x9a9da0, roughness: 0.5, metalness: 0.7 }),
  glass: phys({
    map: glassTexture(), transparent: true, roughness: 0.04, metalness: 0, envMapIntensity: 1.6,
    depthWrite: false, side: THREE.DoubleSide,
  }),
  lens: phys({ color: 0xc9d1d6, roughness: 0.06, metalness: 0.75, clearcoat: 1, envMapIntensity: 1.6, emissive: 0xfff3d6, emissiveIntensity: 0 }),
  tail: std({ color: 0x9c0d0d, roughness: 0.25, emissive: 0xff2010, emissiveIntensity: 0 }),
  amber: std({ color: 0xe77a08, roughness: 0.25 }),
  reflector: std({ color: 0xc41414, roughness: 0.3 }),
  tapeYellow: std({ color: 0xf2c400, roughness: 0.35 }),
  tapeRed: std({ color: 0xc8140f, roughness: 0.35 }),
  tapeWhite: std({ color: 0xf2f2f2, roughness: 0.35 }),
  chevron: std({ map: chevronTexture(), roughness: 0.4 }),
  seat: std({ color: 0x1d1e20, roughness: 0.6, map: fabricTexture('#2a2b2e', '#232427') }),
  carton: std({ color: 0xb98a56, roughness: 0.9 }),
  cartonTape: std({ color: 0xd9c9a3, roughness: 0.5 }),
  sack: std({ color: 0xc9b48a, roughness: 1, map: fabricTexture('#d8c49a', '#b9a57c') }),
  crate: std({ color: 0x1f5fa8, roughness: 0.6 }),
  jar: phys({ color: 0x2f8fd8, roughness: 0.15, transparent: true, opacity: 0.78 }),
  jarCap: std({ color: 0x1b4f8f, roughness: 0.5 }),
  corrugation: corrugationTexture(),
};

/* ---------- Primitive helpers ---------- */

export function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Box centred at x,y,z; pass r for rounded edges. */
export function box(w, h, d, mat, x = 0, y = 0, z = 0, r = 0) {
  const geo = r > 0
    ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
    : new THREE.BoxGeometry(w, h, d);
  return mesh(geo, mat, x, y, z);
}

/** Cylinder whose axis runs along the given axis. r2 makes it a cone frustum. */
export function cyl(r, len, mat, x = 0, y = 0, z = 0, axis = 'z', seg = 20, r2 = r) {
  const geo = new THREE.CylinderGeometry(r2, r, len, seg);
  if (axis === 'z') geo.rotateX(Math.PI / 2);
  if (axis === 'x') geo.rotateZ(-Math.PI / 2);
  return mesh(geo, mat, x, y, z);
}

export function sphere(r, mat, x = 0, y = 0, z = 0, scale = [1, 1, 1]) {
  const m = mesh(new THREE.SphereGeometry(r, 20, 14), mat, x, y, z);
  m.scale.set(...scale);
  return m;
}

/** Capsule between two points: struts, forks, levers. */
export function limb(a, b, r, mat) {
  const va = new THREE.Vector3(...a);
  const dir = new THREE.Vector3(...b).sub(va);
  const m = mesh(new THREE.CapsuleGeometry(r, dir.length(), 4, 10), mat);
  m.position.copy(va).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/** Smooth bent tube through points: handlebars, exhausts, guard rails. */
export function tube(points, r, mat, { closed = false, radial = 8 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', 0.35);
  return mesh(new THREE.TubeGeometry(curve, points.length * 8, r, radial, closed), mat);
}

/** Turn a plane (or any +Z facing part) to face a vehicle direction. */
export function face(obj, dir) {
  obj.rotation.y = { '+z': 0, '-z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 }[dir] ?? 0;
  if (dir === '+y') obj.rotation.x = -Math.PI / 2;
  return obj;
}

/* ---------- Outlines, panels and hollow shells ---------- */

/** Semicircular wheel-arch cut, as outline corners, for an outline running front-wards along the sill. */
export function arch(cx, cy, r, base, n = 12) {
  const a = Math.asin(Math.min(1, (base - cy) / r));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.PI - a - ((Math.PI - 2 * a) * i) / n;
    out.push([cx + r * Math.cos(t), cy + r * Math.sin(t), 0, i < n ? 'arch' : undefined]);
  }
  return out;
}

/**
 * Fillet a closed polygon. corners are [x, y, radius?, tag?]; the tag names the straight edge
 * leaving that corner ('screen' for the windscreen, 'arch' for wheel arches, 'open' to skip).
 */
export function outline(corners) {
  const n = corners.length;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const [x, y, r = 0, tag] = corners[i];
    if (r <= 0) {
      pts.push({ x, y, tag });
      continue;
    }
    const p = new THREE.Vector2(x, y);
    const d1 = new THREE.Vector2(corners[(i - 1 + n) % n][0], corners[(i - 1 + n) % n][1]).sub(p);
    const d2 = new THREE.Vector2(corners[(i + 1) % n][0], corners[(i + 1) % n][1]).sub(p);
    const rr = Math.min(r, d1.length() * 0.45, d2.length() * 0.45);
    const a = p.clone().addScaledVector(d1.normalize(), rr);
    const b = p.clone().addScaledVector(d2.normalize(), rr);
    const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const q = a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(p, 2 * t * (1 - t)).addScaledVector(b, t * t);
      pts.push({ x: q.x, y: q.y, tag: s === steps ? tag : undefined });
    }
  }
  return pts;
}

export function roundedShape(points, r, Ctor = THREE.Shape) {
  const pts = outline(points.map(([x, y]) => [x, y, r]));
  return new Ctor(pts.map((p) => new THREE.Vector2(p.x, p.y)));
}

/** Flat plate cut from a side-view polygon, t thick, centred on z. */
export function plate(points, r, t, mat, z = 0, bevel = 0) {
  const geo = new THREE.ExtrudeGeometry(roundedShape(points, r), {
    depth: t - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel,
    bevelSegments: 3, curveSegments: 8,
  });
  geo.translate(0, 0, -(t - 2 * bevel) / 2);
  return mesh(geo, mat, 0, 0, z);
}

function quad(out, ax, ay, bx, by, z0, z1) {
  out.push(ax, ay, z0, bx, by, z0, bx, by, z1, ax, ay, z0, bx, by, z1, ax, ay, z1);
}

function skinGeometry(positions) {
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo = toCreasedNormals(geo, 0.6);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  return geo;
}

function glassQuad(ax, ay, bx, by, z0, z1) {
  const geo = new THREE.BufferGeometry();
  const pos = [];
  quad(pos, ax, ay, bx, by, z0, z1);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0], 2));
  geo.computeVertexNormals();
  return geo;
}

/** Glass pane filling a side-view polygon at depth z, with UVs spanning its bounding box. */
export function pane(points, r, z) {
  const geo = new THREE.ShapeGeometry(roundedShape(points, r), 8);
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - min.x) / (max.x - min.x), (pos.getY(i) - min.y) / (max.y - min.y));
  }
  const m = mesh(geo, M.glass, 0, 0, z);
  m.castShadow = false;
  m.renderOrder = 2;
  return m;
}

/**
 * Hollow cab: two side panels cut from the side profile (with window openings) joined by a skin
 * that follows the profile across the width, leaving the windscreen open for glass.
 */
export function shell({ corners, width, t = 0.06, bevel = 0.03, holes = [], holeRadius = 0.05, sideGlass = true,
  pillar = 0.09, sill = 0.05, header = 0.06, mat = M.paint }) {
  const g = new THREE.Group();
  const pts = outline(corners);
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, p.y)));
  for (const h of holes) shape.holes.push(roundedShape(h, holeRadius, THREE.Path));

  const depth = t - 2 * bevel;
  const panel = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 8,
  });
  g.add(mesh(panel, mat, 0, 0, width / 2 - depth - bevel));
  g.add(mesh(panel, mat, 0, 0, -width / 2 + bevel));

  const z1 = width / 2 - t + bevel + 0.003;
  const z0 = -z1;
  const body = [];
  const dark = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (a.tag === 'open') continue;
    if (a.tag === 'arch') {
      quad(dark, a.x, a.y, b.x, b.y, z0, z1);
    } else if (a.tag === 'screen') {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const s = [a.x + ux * sill, a.y + uy * sill];
      const e = [b.x - ux * header, b.y - uy * header];
      quad(body, a.x, a.y, s[0], s[1], z0, z1);
      quad(body, e[0], e[1], b.x, b.y, z0, z1);
      quad(body, s[0], s[1], e[0], e[1], z0, z0 + pillar);
      quad(body, s[0], s[1], e[0], e[1], z1 - pillar, z1);
      const glass = mesh(glassQuad(s[0], s[1], e[0], e[1], z0 + pillar, z1 - pillar), M.glass);
      glass.castShadow = false;
      glass.renderOrder = 2;
      g.add(glass);
      g.userData.screen = { a: s, b: e, normal: [uy, -ux] };
    } else {
      quad(body, a.x, a.y, b.x, b.y, z0, z1);
    }
  }
  g.add(mesh(skinGeometry(body), mat));
  if (dark.length) g.add(mesh(skinGeometry(dark), M.trim));
  if (sideGlass) {
    for (const h of holes) {
      for (const side of [-1, 1]) g.add(pane(h.map(([x, y]) => [x, y]), holeRadius, side * (width / 2 - t / 2)));
    }
  }
  return g;
}

/** Dropside or tailgate: pressed panel with ribs and a top rail, lying along X with its base at y = 0. */
export function dropside(length, height, mat = M.paint) {
  const g = new THREE.Group();
  g.add(box(length, height, 0.024, mat, 0, height / 2, 0));
  g.add(box(length, 0.04, 0.05, mat, 0, height - 0.02, 0, 0.012));
  g.add(box(length, 0.035, 0.04, mat, 0, 0.018, 0));
  const n = Math.max(2, Math.round(length / 0.3));
  for (let i = 0; i <= n; i++) {
    const x = -length / 2 + 0.03 + ((length - 0.06) * i) / n;
    g.add(box(0.045, height - 0.07, 0.044, mat, x, height / 2, 0, 0.012));
  }
  return g;
}

/* ---------- Wheels ---------- */

const wheelCache = new Map();

function tyreGeometry(r, w, rimR, round) {
  const s = r - rimR;
  const prof = round
    ? [[rimR, -0.38], [rimR + 0.3 * s, -0.5], [rimR + 0.7 * s, -0.46], [r - 0.06 * s, -0.25], [r, 0],
      [r - 0.06 * s, 0.25], [rimR + 0.7 * s, 0.46], [rimR + 0.3 * s, 0.5], [rimR, 0.38]]
    : [[rimR, -0.4], [rimR + 0.25 * s, -0.5], [rimR + 0.62 * s, -0.5], [r - 0.07 * s, -0.45], [r, -0.36],
      [r, 0.36], [r - 0.07 * s, 0.45], [rimR + 0.62 * s, 0.5], [rimR + 0.25 * s, 0.5], [rimR, 0.4]];
  const geo = new THREE.LatheGeometry(prof.map(([rad, a]) => new THREE.Vector2(rad, a * w)), 44);
  geo.rotateX(Math.PI / 2);
  // Lathe UVs run u around and v across, which is what the tread texture expects.
  const uv = geo.attributes.uv;
  const lugs = Math.round((2 * Math.PI * r) / 0.085);
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * lugs);
  return geo;
}

/**
 * Wheel centred on its axle, spinning about Z, outer face towards +Z.
 * style: 'steel' (dished commercial rim; hub 'out' for front axles, 'in' for the outer of a
 * dual pair), 'plain' (inner dual, tyre and dark rim only) or 'moto' (five-spoke alloy).
 */
export function wheel({ r, w, rimR = r * 0.6, style = 'steel', hub = 'out', rimMat = M.rim }) {
  const key = `${r}|${w}|${rimR}|${style}`;
  if (!wheelCache.has(key)) wheelCache.set(key, tyreGeometry(r, w, rimR, style === 'moto'));
  const g = new THREE.Group();
  const tyre = mesh(wheelCache.get(key), M.rubber);
  g.add(tyre);

  if (style === 'moto') {
    const rimProf = [[rimR, 0.4 * w], [rimR * 0.9, 0.3 * w], [rimR * 0.9, -0.3 * w], [rimR, -0.4 * w]];
    const rim = mesh(new THREE.LatheGeometry(rimProf.map(([a, b]) => new THREE.Vector2(a, b)), 36), M.black);
    rim.geometry.rotateX(Math.PI / 2);
    g.add(rim);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = box(rimR * 0.82, 0.022, 0.02, M.black, Math.cos(a) * rimR * 0.5, Math.sin(a) * rimR * 0.5, 0, 0.006);
      spoke.rotation.z = a;
      g.add(spoke);
    }
    g.add(cyl(rimR * 0.3, w * 1.25, M.engine, 0, 0, 0, 'z', 20));
    g.add(cyl(rimR * 0.1, w * 1.7, M.steel, 0, 0, 0, 'z', 10));
  } else if (style === 'plain') {
    g.add(cyl(rimR, w * 0.7, M.chassis, 0, 0, 0, 'z', 24));
  } else {
    // Dished disc: lip at the bead, cone down to the hub face, which sits proud or recessed.
    const hz = hub === 'out' ? 0.36 * w : -0.22 * w;
    const prof = [
      [rimR, 0.4 * w], [rimR * 0.93, 0.34 * w], [rimR * 0.86, 0.26 * w],
      [rimR * 0.5, hz], [rimR * 0.3, hz + 0.03 * w], [0, hz + 0.03 * w],
    ];
    const dish = mesh(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 36), rimMat);
    dish.geometry.rotateX(Math.PI / 2);
    g.add(dish);
    g.add(cyl(rimR * 0.98, w * 0.7, M.chassis, 0, 0, -0.05 * w, 'z', 24));
    g.add(cyl(rimR * 0.2, 0.06 * w + 0.03, M.steel, 0, 0, hz + 0.05 * w, 'z', 16));
    const slope = (0.26 * w - hz) / (rimR * 0.36);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.add(cyl(rimR * 0.045, 0.03, M.steel, Math.cos(a) * rimR * 0.38, Math.sin(a) * rimR * 0.38, hz + 0.03 * w + 0.01, 'z', 6));
      // Hand holes read as dark ovals on the cone.
      const b = a + Math.PI / 6;
      const hole = mesh(new THREE.CircleGeometry(rimR * 0.085, 14), M.trim,
        Math.cos(b) * rimR * 0.68, Math.sin(b) * rimR * 0.68, hz + slope * rimR * 0.18 + 0.004);
      hole.castShadow = false;
      g.add(hole);
    }
  }
  bake(g);
  g.userData.radius = r;
  return g;
}

/** Place wheels on a vehicle. spec: [x, z, options]; wheels on the left are turned to face out. */
export function addWheels(g, list, specs) {
  for (const [x, z, opts] of specs) {
    const spin = wheel(opts);
    const holder = new THREE.Group();
    holder.position.set(x, opts.r, z);
    if (z < 0) holder.rotation.y = Math.PI;
    holder.add(spin);
    holder.userData.dynamic = true;
    g.add(holder);
    list.push({ mesh: spin, r: opts.r, dir: z < 0 ? 1 : -1 });
  }
}

/* ---------- Decals: plates, lettering, livery ---------- */

const inkMaterials = [];

function decal(w, h, map, dir, x, y, z, { ink = false } = {}) {
  const mat = new THREE.MeshStandardMaterial({
    map, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  if (ink) inkMaterials.push(mat);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return face(m, dir);
}

/** Recolour every livery wordmark, so it stays legible when the paint changes. */
export function setInk(hex) {
  for (const m of inkMaterials) m.color.set(hex);
}

/** Indian registration plate. Commercial vehicles carry black on yellow, private ones black on white. */
export function numberPlate(text, dir, x, y, z, { w = 0.44, commercial = true, lines = 1 } = {}) {
  const h = lines === 2 ? w * 0.62 : w * 0.24;
  const [c, ctx] = canvas(512, Math.round((512 * h) / w));
  const H = c.height;
  ctx.fillStyle = commercial ? '#f6c400' : '#f4f4f0';
  ctx.fillRect(0, 0, 512, H);
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, H - 12);
  ctx.fillStyle = '#111';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (lines === 2) {
    const [a, b] = text;
    ctx.font = `700 ${H * 0.34}px ${BRAND.font}`;
    ctx.fillText(a, 256, H * 0.3, 440);
    ctx.fillText(b, 256, H * 0.7, 440);
  } else {
    ctx.fillStyle = '#12318f';
    ctx.font = `700 ${H * 0.2}px ${BRAND.font}`;
    ctx.fillText('IND', 44, H * 0.72);
    ctx.fillStyle = '#111';
    ctx.font = `700 ${H * 0.62}px ${BRAND.font}`;
    ctx.fillText(text, 286, H * 0.54, 400);
  }
  const g = new THREE.Group();
  const back = box(w + 0.012, h + 0.012, 0.008, M.black, 0, 0, -0.005);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture(c), roughness: 0.4 }));
  g.add(back, front);
  g.position.set(x, y, z);
  return face(g, dir);
}

/** Brand wordmark, drawn white so the material colour inks it. */
export function wordmark(w, dir, x, y, z, { strap = '' } = {}) {
  const aspect = strap ? 3.2 : 4.2;
  const [c, ctx] = canvas(1024, Math.round(1024 / aspect));
  const H = c.height;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  const size = strap ? H * 0.66 : H * 0.86;
  ctx.font = `800 expanded ${size}px ${BRAND.font}`;
  ctx.letterSpacing = `${-size * 0.03}px`;
  const text = BRAND.wordmark;
  const scale = Math.min(1, 900 / ctx.measureText(text).width);
  ctx.save();
  ctx.scale(scale, 1);
  ctx.fillText(text, 8, strap ? H * 0.6 : H * 0.8);
  const end = 8 + ctx.measureText(text).width;
  ctx.beginPath();
  ctx.arc(end + size * 0.16, (strap ? H * 0.6 : H * 0.8) - size * 0.09, size * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (strap) {
    ctx.letterSpacing = '0px';
    ctx.font = `500 ${H * 0.17}px ${BRAND.font}`;
    ctx.fillText(strap, 12, H * 0.9);
  }
  return decal(w, w / aspect, texture(c), dir, x, y, z, { ink: true });
}

/** Hand-painted truck lettering across the back doors. Returns the texture for both door halves. */
export function hornTexture() {
  const [c, ctx] = canvas(1024, 512);
  const font = BRAND.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const painted = (text, x, y, size, fill, shade) => {
    ctx.font = `800 expanded ${size}px ${font}`;
    ctx.fillStyle = shade;
    ctx.fillText(text, x + size * 0.05, y + size * 0.06);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  };
  painted('HORN', 196, 170, 86, '#d32716', '#14213d');
  painted('PLEASE', 806, 170, 72, '#d32716', '#14213d');
  ctx.fillStyle = '#f2b600';
  ctx.beginPath();
  ctx.arc(512, 170, 70, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#14213d';
  ctx.lineWidth = 10;
  ctx.stroke();
  painted('OK', 512, 175, 62, '#14213d', 'rgba(0,0,0,0)');
  ctx.strokeStyle = '#1f6f43';
  ctx.lineWidth = 8;
  for (const y of [300, 316]) {
    ctx.beginPath();
    ctx.moveTo(110, y);
    ctx.lineTo(914, y);
    ctx.stroke();
  }
  painted('USE DIPPER AT NIGHT', 512, 392, 44, '#14213d', 'rgba(0,0,0,0)');
  return texture(c);
}

export function texturePlane(w, h, map, dir, x, y, z) {
  return decal(w, h, map, dir, x, y, z);
}

/* ---------- Lamps ---------- */

let flareTex;

/** Soft additive glow in front of a lamp; hidden until the lights are switched on. */
export function flare(list, x, y, z, size = 0.9) {
  if (!flareTex) {
    const [c, ctx] = canvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,246,224,1)');
    g.addColorStop(0.25, 'rgba(255,240,205,0.45)');
    g.addColorStop(1, 'rgba(255,240,205,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    flareTex = texture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: flareTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
  }));
  s.position.set(x, y, z);
  s.scale.setScalar(size);
  s.userData.dynamic = true;
  list.push(s);
  return s;
}

/* ---------- Cargo ---------- */

export function carton(w, h, d) {
  const g = new THREE.Group();
  g.add(box(w, h, d, M.carton, 0, h / 2, 0));
  const tape = box(w * 1.002, 0.004, d * 0.16, M.cartonTape, 0, h + 0.001, 0);
  tape.castShadow = false;
  g.add(tape);
  return g;
}

export function sack(l = 0.62) {
  const g = new THREE.Group();
  g.add(sphere(0.5, M.sack, 0, 0.1, 0, [l, 0.2, l * 0.62]));
  return g;
}

export function waterJar() {
  const g = new THREE.Group();
  g.add(cyl(0.135, 0.38, M.jar, 0, 0.19, 0, 'y', 20));
  g.add(cyl(0.135, 0.06, M.jar, 0, 0.41, 0, 'y', 20, 0.04));
  g.add(cyl(0.04, 0.05, M.jarCap, 0, 0.455, 0, 'y', 12));
  return g;
}

export function crate(w = 0.5, h = 0.28, d = 0.36) {
  const g = new THREE.Group();
  g.add(box(w, h, d, M.crate, 0, h / 2, 0, 0.02));
  g.add(box(w - 0.06, 0.01, d - 0.06, M.trim, 0, h + 0.001, 0));
  return g;
}

/** Position cargo items and register them so the load can be animated in. */
export function place(list, parent, item, x, y, z, ry = 0) {
  item.position.set(x, y, z);
  item.rotation.y = ry;
  item.userData.dynamic = true;
  item.userData.rest = y;
  bake(item);
  parent.add(item);
  list.push(item);
  return item;
}

/* ---------- Baking ---------- */

function isDynamic(o, root) {
  for (let p = o; p && p !== root; p = p.parent) if (p.userData.dynamic) return true;
  return false;
}

/**
 * Merge every static mesh under root into one mesh per material. Parts flagged
 * userData.dynamic (wheels, doors, cargo, glows) are left alone so they can still move.
 */
export function bake(root) {
  root.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const done = [];
  root.traverse((o) => {
    if (!o.isMesh || isDynamic(o, root)) return;
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    }
    if (!geo.attributes.uv) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    }
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
    const key = `${o.material.uuid}|${o.castShadow}|${o.renderOrder}`;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, cast: o.castShadow, order: o.renderOrder, geos: [] });
    buckets.get(key).geos.push(geo);
    done.push(o);
  });
  for (const o of done) o.removeFromParent();
  for (const { mat, cast, order, geos } of buckets.values()) {
    const merged = new THREE.Mesh(mergeGeometries(geos, false), mat);
    merged.castShadow = cast;
    merged.receiveShadow = true;
    merged.renderOrder = order;
    root.add(merged);
    geos.forEach((geo) => geo.dispose());
  }
  // Drop the now-empty groups left behind.
  const empty = [];
  root.traverse((o) => { if (o !== root && !o.isMesh && !o.isSprite && o.children.length === 0 && !o.userData.dynamic) empty.push(o); });
  empty.forEach((o) => o.removeFromParent());
  return root;
}

/** Contact shadow that travels with a vehicle. */
export function contactShadow(length, width) {
  const [c, ctx] = canvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.5)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.26)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(length, width).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texture(c), transparent: true, depthWrite: false, toneMapped: false }),
  );
  m.position.y = 0.004;
  m.renderOrder = -1;
  m.userData.dynamic = true;
  return m;
}

/** Steering column from bottom to top with the wheel square to it. */
export function steeringWheel(r, bottom, top) {
  const g = new THREE.Group();
  g.add(limb(bottom, top, 0.018, M.black));
  const dir = new THREE.Vector3(...top).sub(new THREE.Vector3(...bottom)).normalize();
  const rim = mesh(new THREE.TorusGeometry(r, 0.015, 8, 28), M.black, ...top);
  rim.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  rim.add(box(r * 2, 0.03, 0.014, M.black), box(0.03, r, 0.014, M.black, 0, -r / 2, 0), cyl(0.04, 0.03, M.black));
  g.add(rim);
  return g;
}
