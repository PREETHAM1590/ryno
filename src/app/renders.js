// The app's vehicle pictures are the website's own 3D models, drawn once off screen: a three-quarter view for the
// vehicle cards and a view from straight above for the tracking map, where it turns to face the road.
// Rendered during the splash on the first launch and kept on the phone, so later launches show them at once.
import { BRAND } from '../brand.js';

const KEY = 'bhejo-app-renders-v4';
/** Map sprites: frames round the compass, each this many pixels square, looked at from this angle above. */
export const SPRITE_FRAMES = 16;
const SPRITE_PX = 160;
const SPRITE_PITCH = 52;

/** The turntable on the home cards: the vehicle from this many angles round it, each frame this size. */
export const TURN_FRAMES = 36;
const TURN_W = 240;
const TURN_H = 150;

/** The sprite frame for a heading in degrees clockwise from north. */
export const spriteFrame = (heading) => Math.round((((heading % 360) + 360) % 360) / (360 / SPRITE_FRAMES)) % SPRITE_FRAMES;

/** A map marker showing a vehicle sprite at one frame; the outer span stands it up on a tilted map. */
export const spriteHtml = (sheet, size, frame = 0) => `<span class="sprite3d" style="width:${size}px;height:${size}px"><span class="sprite3d__img" style="background-image:url(${sheet});background-size:${SPRITE_FRAMES * 100}% 100%;background-position:${((frame / (SPRITE_FRAMES - 1)) * 100).toFixed(4)}% 0"></span></span>`;

/** Turns a sprite marker to a heading. */
export function setSpriteHeading(markerEl, heading) {
  const img = markerEl?.querySelector('.sprite3d__img');
  if (img) img.style.backgroundPosition = `${((spriteFrame(heading) / (SPRITE_FRAMES - 1)) * 100).toFixed(4)}% 0`;
}
const IDS = ['bike', 'trike', 'mini', 'truck'];
const BUILD = {
  bike: () => import('../scene/vehicles/bike.js').then((m) => m.buildBike()),
  trike: () => import('../scene/vehicles/trike.js').then((m) => m.buildTrike()),
  mini: () => import('../scene/vehicles/mini.js').then((m) => m.buildMini()),
  truck: () => import('../scene/vehicles/truck.js').then((m) => m.buildTruck()),
};

let job = null;
let ready = null;

/** The pictures once drawn, or null before that (and where the phone cannot draw 3D). */
export const pictures = () => ready;

/** { bike: { side, top }, … } — resolves to null when WebGL is not available. */
export function loadPictures() {
  job ??= (async () => {
    try {
      // Earlier pictures: loosely framed (v1), without the turning map sprites (v2), without the turntable (v3).
      localStorage.removeItem('bhejo-app-renders-v1');
      localStorage.removeItem('bhejo-app-renders-v2');
      localStorage.removeItem('bhejo-app-renders-v3');
    } catch {}
    try {
      const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (kept && IDS.every((id) => kept[id]?.side && kept[id]?.top && kept[id]?.sprite && kept[id]?.turn)) return (ready = kept);
    } catch {}
    try {
      ready = await draw();
      try {
        localStorage.setItem(KEY, JSON.stringify(ready));
      } catch {}
    } catch {
      ready = null;
    }
    return ready;
  })();
  return job;
}

const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 300 }) : setTimeout(r, 16)));

async function draw() {
  const [THREE, { createStudio }, { setInk }] = await Promise.all([
    import('three'),
    import('../scene/studio.js'),
    import('../scene/kit.js'),
  ]);
  const canvas = document.createElement('canvas');
  const { renderer, scene } = createStudio(canvas);
  renderer.setPixelRatio(1);
  setInk(BRAND.accent);
  const type = 'image/webp';
  const out = {};

  for (const id of IDS) {
    const v = await BUILD[id]();
    v.setBay?.(0);
    scene.add(v.group);
    v.group.updateMatrixWorld(true);

    // Three-quarter view from the front left, a little above, the way the website's cards show the fleet.
    renderer.setSize(640, 400, false);
    const side = new THREE.PerspectiveCamera(24, 640 / 400, 0.2, 200);
    const d = v.size.length * 1.3 + 2.3;
    const mid = v.size.height * 0.46;
    side.position.set(Math.cos(0.72) * d, mid + d * 0.17, Math.sin(0.72) * d);
    side.lookAt(0, mid, 0);
    renderer.render(scene, side);
    const sideUrl = canvas.toDataURL(type, 0.9);

    // From straight above, front to the top of the picture, framed on the vehicle with room for its shadow.
    const box = new THREE.Box3();
    v.group.traverseVisible((o) => o.isMesh && box.expandByObject(o));
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const fov = 18;
    const span = Math.max(s.x, s.z) * 1.14;
    const h = span / 2 / Math.tan((fov * Math.PI) / 360) + s.y;
    renderer.setSize(320, 320, false);
    const top = new THREE.PerspectiveCamera(fov, 1, 0.5, h + 10);
    top.position.set(c.x, h, c.z);
    top.up.set(1, 0, 0);
    top.lookAt(c.x, 0, c.z);
    renderer.render(scene, top);
    const topUrl = cropSquare(canvas, 192, type);

    // The map sprite: the vehicle from 16 headings, seen from the south and above, the way a map is looked at.
    // On the map each vehicle shows the frame for the way it drives, so it turns corners in 3D.
    const pivot = new THREE.Group();
    v.group.position.set(-c.x, 0, -c.z);
    pivot.add(v.group);
    scene.add(pivot);
    const half = Math.max(s.x, s.z) * 0.6;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 100);
    const pitch = (SPRITE_PITCH * Math.PI) / 180;
    cam.position.set(0, Math.sin(pitch) * 30 + s.y * 0.3, Math.cos(pitch) * 30);
    cam.lookAt(0, s.y * 0.3, 0);
    renderer.setSize(SPRITE_PX, SPRITE_PX, false);
    const sheet = document.createElement('canvas');
    sheet.width = SPRITE_PX * SPRITE_FRAMES;
    sheet.height = SPRITE_PX;
    const sctx = sheet.getContext('2d');
    for (let k = 0; k < SPRITE_FRAMES; k++) {
      // Heading k × 22.5° clockwise from north (the top of the screen); the model's front is +x.
      pivot.rotation.y = Math.PI / 2 - (k * 2 * Math.PI) / SPRITE_FRAMES;
      renderer.render(scene, cam);
      sctx.drawImage(canvas, k * SPRITE_PX, 0);
    }

    // The turntable: the card's three-quarter view, with the vehicle turning a full circle on the spot.
    renderer.setSize(TURN_W, TURN_H, false);
    const turnCam = new THREE.PerspectiveCamera(24, TURN_W / TURN_H, 0.2, 200);
    const td = Math.max(s.x, s.z) * 1.3 + 2.3;
    const tmid = s.y * 0.46;
    turnCam.position.set(Math.cos(0.72) * td, tmid + td * 0.17, Math.sin(0.72) * td);
    turnCam.lookAt(0, tmid, 0);
    const turn = document.createElement('canvas');
    turn.width = TURN_W * TURN_FRAMES;
    turn.height = TURN_H;
    const tctx = turn.getContext('2d');
    for (let k = 0; k < TURN_FRAMES; k++) {
      pivot.rotation.y = (-k * 2 * Math.PI) / TURN_FRAMES;
      renderer.render(scene, turnCam);
      tctx.drawImage(canvas, k * TURN_W, 0);
    }
    pivot.rotation.y = 0;

    out[id] = { side: sideUrl, top: topUrl, sprite: sheet.toDataURL(type, 0.88), turn: turn.toDataURL(type, 0.8) };

    pivot.remove(v.group);
    scene.remove(pivot);
    await idle();
  }
  renderer.dispose();
  return out;
}

/**
 * The picture cut to a square around what is drawn (the vehicle and its shadow), centred, so a marker of a given
 * size shows the vehicle that size and not mostly empty space. The square keeps it turning about its middle.
 */
function cropSquare(src, px, type) {
  const w = src.width;
  const h = src.height;
  const copy = document.createElement('canvas');
  copy.width = w;
  copy.height = h;
  const ctx = copy.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return copy.toDataURL(type, 0.9);
  // Centred on the middle of the picture, as the vehicle is, so it still turns about its own centre.
  const half = Math.max(w / 2 - x0, x1 - w / 2, h / 2 - y0, y1 - h / 2) + 2;
  const out = document.createElement('canvas');
  out.width = px;
  out.height = px;
  out.getContext('2d').drawImage(copy, w / 2 - half, h / 2 - half, half * 2, half * 2, 0, 0, px, px);
  return out.toDataURL(type, 0.9);
}

/**
 * The vehicle turning slowly on the spot (the turntable strip played frame by frame, app.css), or its still
 * picture until the pictures are ready.
 */
export function vehicleTurning(id, cls = '') {
  const url = ready?.[id]?.turn;
  if (!url) return vehiclePicture(id, 'side', cls);
  return `<span class="turntable ${cls}" role="img" aria-hidden="true" style="background-image:url(${url});background-size:${TURN_FRAMES * 100}% 100%"></span>`;
}

/** An <img> of a vehicle, or its plain icon until the pictures are ready. */
export function vehiclePicture(id, kind = 'side', cls = '') {
  const url = ready?.[id]?.[kind];
  return url
    ? `<img class="${cls}" src="${url}" alt="" decoding="async" />`
    : `<span class="${cls} is-pending" aria-hidden="true"></span>`;
}
