import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const ACCENT = 0xc8f542;

const phys = (o) => new THREE.MeshPhysicalMaterial(o);
const std = (o) => new THREE.MeshStandardMaterial(o);

export const M = {
  white: phys({ color: 0xe6eaee, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.14 }),
  accent: phys({ color: ACCENT, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.14 }),
  graphite: phys({ color: 0x1c222b, roughness: 0.42, metalness: 0.45, clearcoat: 0.6 }),
  plastic: std({ color: 0x0f1216, roughness: 0.72 }),
  rubber: std({ color: 0x09090b, roughness: 0.93 }),
  chrome: std({ color: 0xd8dde3, metalness: 1, roughness: 0.16 }),
  steel: std({ color: 0x8b929c, metalness: 0.85, roughness: 0.42 }),
  glass: phys({ color: 0x08111b, roughness: 0.05, metalness: 0.35, clearcoat: 1, envMapIntensity: 1.8 }),
  head: std({ color: 0xffffff, emissive: 0xfff0cf, emissiveIntensity: 3.6 }),
  drl: std({ color: 0xffffff, emissive: ACCENT, emissiveIntensity: 2.6 }),
  tail: std({ color: 0x3a0000, emissive: 0xff1c1c, emissiveIntensity: 1.7 }),
  amber: std({ color: 0x3a1c00, emissive: 0xff8a1a, emissiveIntensity: 1.6 }),
  seat: std({ color: 0x14161a, roughness: 0.55 }),
  fabric: std({ color: 0x1a1f27, roughness: 0.85 }),
  plate: std({ color: 0xf4f4ee, roughness: 0.5 }),
};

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
    ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
    : new THREE.BoxGeometry(w, h, d);
  return mesh(geo, mat, x, y, z);
}

/** Cylinder whose axis runs along the given world axis. */
export function cyl(r, len, mat, x = 0, y = 0, z = 0, axis = 'z', seg = 24) {
  const geo = new THREE.CylinderGeometry(r, r, len, seg);
  if (axis === 'z') geo.rotateX(Math.PI / 2);
  if (axis === 'x') geo.rotateZ(Math.PI / 2);
  return mesh(geo, mat, x, y, z);
}

/** Capsule between two points, used for struts and limbs. */
export function limb(a, b, r, mat) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const m = mesh(new THREE.CapsuleGeometry(r, dir.length(), 6, 12), mat);
  m.position.copy(va).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/** Side profile (XY) extruded across the vehicle width (Z), centred on z = 0. */
export function extrude(shape, width, bevel, mat) {
  const depth = width - 2 * bevel;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 5,
    curveSegments: 20,
  });
  geo.translate(0, 0, -depth / 2);
  return mesh(geo, mat);
}

/** Closed polygon with rounded corners. */
export function roundedPoly(points, r) {
  const s = new THREE.Shape();
  const n = points.length;
  const v = points.map(([x, y]) => new THREE.Vector2(x, y));
  for (let i = 0; i < n; i++) {
    const p = v[i];
    const prev = v[(i - 1 + n) % n];
    const next = v[(i + 1) % n];
    const a = p.clone().add(prev.clone().sub(p).setLength(r));
    const b = p.clone().add(next.clone().sub(p).setLength(r));
    if (i === 0) s.moveTo(a.x, a.y);
    else s.lineTo(a.x, a.y);
    s.quadraticCurveTo(p.x, p.y, b.x, b.y);
  }
  s.closePath();
  return s;
}

/** The same flat panel (side window, trim) on both flanks of a body of half-width zHalf. */
export function sidePanels(points, zHalf, mat, r = 0.05, t = 0.02) {
  const geo = new THREE.ExtrudeGeometry(roundedPoly(points, r), { depth: t, bevelEnabled: false, curveSegments: 8 });
  const g = new THREE.Group();
  g.add(mesh(geo, mat, 0, 0, zHalf - t + 0.007), mesh(geo, mat, 0, 0, -zHalf - 0.007));
  return g;
}

/** Thin panel lying on the slanted face between two profile points (windscreens). */
export function slantPanel([ax, ay], [bx, by], width, mat, inset = 0.06, t = 0.03) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const m = box(len * (1 - 2 * inset), t, width, mat, 0, 0, 0, 0.012);
  // Outward normal of a counter-clockwise outline is the right-hand side of travel.
  const nx = dy / len;
  const ny = -dx / len;
  m.position.set((ax + bx) / 2 + nx * 0.004, (ay + by) / 2 + ny * 0.004, 0);
  m.rotation.z = Math.atan2(dy, dx);
  return m;
}

const wheelGeoCache = new Map();

/** Wheel centred on its axle (axle along Z). Returned group spins about Z. */
export function wheel(r, w, style = 'alloy') {
  const key = `${r}|${w}|${style}`;
  if (!wheelGeoCache.has(key)) {
    const profile = [
      [0.6, -0.5], [0.9, -0.5], [0.975, -0.42], [1, -0.28],
      [1, 0.28], [0.975, 0.42], [0.9, 0.5], [0.6, 0.5],
    ].map(([a, b]) => new THREE.Vector2(a * r, b * w));
    const tire = new THREE.LatheGeometry(profile, 40);
    tire.rotateX(Math.PI / 2);
    wheelGeoCache.set(key, tire);
  }
  const g = new THREE.Group();
  const rubber = M.rubber.clone();
  rubber.side = THREE.DoubleSide;
  g.add(mesh(wheelGeoCache.get(key), rubber));

  const rimR = 0.62 * r;
  if (style === 'steel') {
    g.add(cyl(rimR, w * 0.8, M.steel));
    g.add(cyl(rimR * 0.5, w * 1.06, M.graphite));
    g.add(cyl(rimR * 0.22, w * 1.16, M.chrome));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.add(cyl(rimR * 0.1, w * 0.84, M.plastic, Math.cos(a) * rimR * 0.74, Math.sin(a) * rimR * 0.74, 0, 'z', 10));
      g.add(cyl(rimR * 0.045, w * 1.1, M.chrome, Math.cos(a) * rimR * 0.36, Math.sin(a) * rimR * 0.36, 0, 'z', 6));
    }
  } else {
    g.add(cyl(rimR, w * 0.7, M.plastic));
    for (const side of [-1, 1]) {
      const lip = mesh(new THREE.TorusGeometry(rimR * 0.95, rimR * 0.07, 8, 36), M.chrome, 0, 0, side * w * 0.4);
      g.add(lip);
      for (let i = 0; i < 5; i++) {
        const spoke = box(rimR * 0.92, rimR * 0.2, w * 0.08, M.chrome, 0, 0, 0, rimR * 0.03);
        const a = (i / 5) * Math.PI * 2;
        spoke.position.set(Math.cos(a) * rimR * 0.48, Math.sin(a) * rimR * 0.48, side * w * 0.4);
        spoke.rotation.z = a;
        g.add(spoke);
      }
    }
    g.add(cyl(rimR * 0.24, w * 0.9, M.graphite));
  }
  g.userData.radius = r;
  return g;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function drawMark(ctx, x, y, s, dark = '#11151b') {
  ctx.fillStyle = '#c8f542';
  ctx.beginPath();
  ctx.roundRect(x, y, s, s, s * 0.26);
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = s * 0.13;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const o of [0.26, 0.5]) {
    ctx.beginPath();
    ctx.moveTo(x + s * o, y + s * 0.28);
    ctx.lineTo(x + s * (o + 0.22), y + s * 0.5);
    ctx.lineTo(x + s * o, y + s * 0.72);
    ctx.stroke();
  }
}

/** Livery decal: brand mark, wordmark and a chevron band. aspect = width / height. */
export function liveryTexture(aspect = 2.6, { tagline = true, ink = '#11151b' } = {}) {
  const h = 512;
  const w = Math.round(h * aspect);
  const [c, ctx] = canvas(w, h);
  const font = '"Sora Variable", "Inter Variable", system-ui, sans-serif';

  const mark = h * 0.3;
  const top = tagline ? h * 0.2 : h * 0.3;
  drawMark(ctx, h * 0.12, top, mark, ink);
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${mark * 0.92}px ${font}`;
  ctx.fillText('HAULWAY', h * 0.12 + mark * 1.28, top + mark * 0.53);
  if (tagline) {
    ctx.font = `500 ${h * 0.075}px ${font}`;
    ctx.fillStyle = 'rgba(17,21,27,0.72)';
    ctx.fillText('ELECTRIC FREIGHT NETWORK  ·  HAULWAY.IN', h * 0.12, top + mark + h * 0.12);
  }

  // Chevron band along the bottom edge.
  const bandY = h * 0.84;
  const bandH = h * 0.1;
  ctx.fillStyle = '#c8f542';
  ctx.fillRect(0, bandY, w, bandH);
  ctx.fillStyle = ink;
  for (let x = w - h * 0.9; x < w; x += bandH * 1.5) {
    ctx.beginPath();
    ctx.moveTo(x, bandY);
    ctx.lineTo(x + bandH * 0.7, bandY);
    ctx.lineTo(x + bandH * 1.2, bandY + bandH / 2);
    ctx.lineTo(x + bandH * 0.7, bandY + bandH);
    ctx.lineTo(x, bandY + bandH);
    ctx.lineTo(x + bandH * 0.5, bandY + bandH / 2);
    ctx.closePath();
    ctx.fill();
  }
  return toTexture(c);
}

export function markTexture() {
  const [c, ctx] = canvas(256, 256);
  drawMark(ctx, 40, 40, 176, '#11151b');
  return toTexture(c);
}

export function decal(w, h, map, x, y, z, faceBack = false) {
  const mat = new THREE.MeshStandardMaterial({
    map, transparent: true, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  if (faceBack) m.rotation.y = Math.PI;
  return m;
}

/** Soft radial glow, used for headlight flares, lamp pools and selection rings. */
export function glowTexture({ inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', cx = 0.5, size = 256 } = {}) {
  const [c, ctx] = canvas(size, size);
  // Falloff reaches zero on every edge even when the hotspot is off-centre: each side of the
  // hotspot gets its own horizontal radius.
  const ry = size / 2;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
  g.addColorStop(0, inner);
  g.addColorStop(0.3, inner.replace(/[\d.]+\)$/, '0.32)'));
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  for (const [x0, rx] of [[0, size * cx], [size * cx, size * (1 - cx)]]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, rx, size);
    ctx.clip();
    ctx.translate(size * cx, ry);
    ctx.scale(rx / ry, 1);
    ctx.fillRect(-size * 4, -size, size * 8, size * 2);
    ctx.restore();
  }
  return toTexture(c);
}

export function ringTexture() {
  const s = 256;
  const [c, ctx] = canvas(s, s);
  const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.2, s / 2, s / 2, s * 0.5);
  g.addColorStop(0, 'rgba(200,245,66,0)');
  g.addColorStop(0.72, 'rgba(200,245,66,0.12)');
  g.addColorStop(0.9, 'rgba(200,245,66,0.85)');
  g.addColorStop(1, 'rgba(200,245,66,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return toTexture(c);
}

export { canvas as makeCanvas, toTexture };
