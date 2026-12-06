// The app's vehicle pictures are the website's own 3D models, drawn once off screen: a three-quarter view for the
// vehicle cards and a view from straight above for the tracking map, where it turns to face the road.
// Rendered during the splash on the first launch and kept on the phone, so later launches show them at once.
import { BRAND } from '../brand.js';

const KEY = 'bhejo-app-renders-v1';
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
      const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (kept && IDS.every((id) => kept[id]?.side && kept[id]?.top)) return (ready = kept);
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
    renderer.setSize(160, 160, false);
    const top = new THREE.PerspectiveCamera(fov, 1, 0.5, h + 10);
    top.position.set(c.x, h, c.z);
    top.up.set(1, 0, 0);
    top.lookAt(c.x, 0, c.z);
    renderer.render(scene, top);
    out[id] = { side: sideUrl, top: canvas.toDataURL(type, 0.9) };

    scene.remove(v.group);
    await idle();
  }
  renderer.dispose();
  return out;
}

/** An <img> of a vehicle, or its plain icon until the pictures are ready. */
export function vehiclePicture(id, kind = 'side', cls = '') {
  const url = ready?.[id]?.[kind];
  return url
    ? `<img class="${cls}" src="${url}" alt="" decoding="async" />`
    : `<span class="${cls} is-pending" aria-hidden="true"></span>`;
}
