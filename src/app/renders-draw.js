// Draws the app's vehicle pictures from the website's 3D models (renders.js keeps and hands them out). Runs in the
// 3D worker where the browser can draw 3D there, so the page never waits on it; on the page otherwise, in short
// steps with a breath between them.
import { BRAND } from '../brand.js';
import { SPRITE_FRAMES, SPRITE_PX, SPRITE_PITCH } from './renders.js';

const IDS = ['bike', 'trike', 'mini', 'truck'];
const BUILD = {
  bike: () => import('../scene/vehicles/bike.js').then((m) => m.buildBike()),
  trike: () => import('../scene/vehicles/trike.js').then((m) => m.buildTrike()),
  mini: () => import('../scene/vehicles/mini.js').then((m) => m.buildMini()),
  truck: () => import('../scene/vehicles/truck.js').then((m) => m.buildTruck()),
};

const idle = () =>
  new Promise((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 300 }) : setTimeout(r, 0)));

const makeCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

const blobUrl = (blob) =>
  typeof FileReaderSync === 'function'
    ? new FileReaderSync().readAsDataURL(blob)
    : new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

/** A 2D canvas as a data URL, compressed in the background rather than while the page waits (toDataURL). */
function encode(canvas, type, quality) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type, quality }).then(blobUrl);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => (blob ? resolve(blobUrl(blob)) : resolve(canvas.toDataURL(type, quality))), type, quality);
  });
}

/** What the 3D canvas shows now, copied to a 2D canvas so it can be encoded after the next render. */
function snapshot(src) {
  const c = makeCanvas(src.width, src.height);
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

/** { bike: { side, top, sprite, spriteEmpty }, … } as data URLs. Throws where 3D cannot be drawn. */
export async function drawPictures() {
  const [THREE, { createStudio }, { setInk }] = await Promise.all([
    import('three'),
    import('../scene/studio.js'),
    import('../scene/kit.js'),
  ]);
  const canvas = makeCanvas(1, 1);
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
    await idle();

    // Three-quarter view from the front left, a little above, the way the website's cards show the fleet.
    renderer.setSize(640, 400, false);
    const side = new THREE.PerspectiveCamera(24, 640 / 400, 0.2, 200);
    const d = v.size.length * 1.3 + 2.3;
    const mid = v.size.height * 0.46;
    side.position.set(Math.cos(0.72) * d, mid + d * 0.17, Math.sin(0.72) * d);
    side.lookAt(0, mid, 0);
    // Shaders compiled in the background, so the first render of each vehicle is not one long step.
    try {
      await renderer.compileAsync(scene, side);
    } catch {}
    await idle();
    renderer.render(scene, side);
    const sideUrl = await encode(snapshot(canvas), type, 0.9);
    await idle();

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
    const topUrl = await cropSquare(snapshot(canvas), 192, type);
    await idle();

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
    // Two sheets: loaded (the goods aboard, on the way to the drop) and empty (on the way to the pickup).
    const sheetOf = async () => {
      const sheet = makeCanvas(SPRITE_PX * SPRITE_FRAMES, SPRITE_PX);
      const sctx = sheet.getContext('2d');
      for (let k = 0; k < SPRITE_FRAMES; k++) {
        // Heading k × 22.5° clockwise from north (the top of the screen); the model's front is +x.
        pivot.rotation.y = Math.PI / 2 - (k * 2 * Math.PI) / SPRITE_FRAMES;
        renderer.render(scene, cam);
        sctx.drawImage(canvas, k * SPRITE_PX, 0);
        // A breath every few frames, so the page keeps answering while the sheet is drawn.
        if (k % 4 === 3) await idle();
      }
      return encode(sheet, type, 0.88);
    };
    const loadedSheet = await sheetOf();
    for (const part of v.cargo ?? []) part.visible = false;
    const emptySheet = await sheetOf();
    for (const part of v.cargo ?? []) part.visible = true;

    out[id] = { side: sideUrl, top: topUrl, sprite: loadedSheet, spriteEmpty: emptySheet };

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
function cropSquare(copy, px, type) {
  const w = copy.width;
  const h = copy.height;
  const data = copy.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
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
  if (x1 < 0) return encode(copy, type, 0.9);
  // Centred on the middle of the picture, as the vehicle is, so it still turns about its own centre.
  const half = Math.max(w / 2 - x0, x1 - w / 2, h / 2 - y0, y1 - h / 2) + 2;
  const out = makeCanvas(px, px);
  out.getContext('2d').drawImage(copy, w / 2 - half, h / 2 - half, half * 2, half * 2, 0, 0, px, px);
  return encode(out, type, 0.9);
}
