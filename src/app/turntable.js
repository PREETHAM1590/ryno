// The home cards' vehicles, live: the website's 3D models turning slowly on the spot, smooth at every angle.
// One small WebGL renderer draws the four side by side in one canvas and copies each into its card's own
// canvas, so four cards cost one 3D context and one copy out of it. It draws only while the cards are on screen, at 30 frames a second; until it is
// ready (or where the phone has no WebGL, or asks for less motion) each card keeps its still picture.
import { BRAND } from '../brand.js';

const BUILD = {
  bike: () => import('../scene/vehicles/bike.js').then((m) => m.buildBike()),
  trike: () => import('../scene/vehicles/trike.js').then((m) => m.buildTrike()),
  mini: () => import('../scene/vehicles/mini.js').then((m) => m.buildMini()),
  truck: () => import('../scene/vehicles/truck.js').then((m) => m.buildTruck()),
};
/** One full turn takes this long: slow enough to look at, not so slow it reads as stuck. */
const TURN_SECONDS = 16;
const START_YAW = 0.72;

let engine = null;
const models = {};
const cards = new Set();
let visible = false;
let frame = 0;
let lastDraw = 0;
let started = 0;

const SLOTS = ['bike', 'trike', 'mini', 'truck'];

async function makeEngine() {
  const [THREE, { createStudio }, { setInk }] = await Promise.all([
    import('three'),
    import('../scene/studio.js'),
    import('../scene/kit.js'),
  ]);
  const canvas = document.createElement('canvas');
  const studio = createStudio(canvas);
  setInk(BRAND.accent);
  // No live shadow maps: at card size a soft painted shadow under each vehicle reads the same and costs nothing
  // per frame (blob(), below), where a shadow map would be redrawn for every vehicle on every frame.
  studio.renderer.shadowMap.enabled = false;
  const blob = document.createElement('canvas');
  blob.width = blob.height = 128;
  const g = blob.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.32)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.14)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const shadowTexture = new THREE.CanvasTexture(blob);
  return {
    THREE,
    canvas,
    renderer: studio.renderer,
    scene: studio.scene,
    camera: new THREE.PerspectiveCamera(24, 1.6, 0.2, 200),
    /** A soft shadow on the floor under a vehicle of this size. */
    shadowFor(size) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(size.length * 1.2, size.width * 1.9).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, toneMapped: false }),
      );
      m.position.y = 0.01;
      m.renderOrder = -1;
      return m;
    },
  };
}

function draw(now) {
  frame = requestAnimationFrame(draw);
  if (!visible || document.hidden || !engine) return;
  // 30 frames a second is smooth for a slow turn and half the work of 60.
  if (now - lastDraw < 31) return;
  lastDraw = now;
  const { renderer, scene, camera, canvas } = engine;
  const yaw = START_YAW + ((now - started) / 1000 / TURN_SECONDS) * Math.PI * 2;

  const live = [...cards].filter((el) => {
    if (!el.isConnected) cards.delete(el);
    return el.isConnected && models[el.dataset.turn]?.ready && el.clientWidth && el.clientHeight;
  });
  if (!live.length) return;
  // Every vehicle side by side in one canvas, each in its own slot, then copied out to the cards in one go.
  const w = live[0].clientWidth;
  const h = live[0].clientHeight;
  const ratio = renderer.getPixelRatio();
  const n = SLOTS.length;
  if (canvas.width !== Math.round(w * n * ratio) || canvas.height !== Math.round(h * ratio)) {
    renderer.setSize(w * n, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  renderer.setScissorTest(true);
  renderer.setClearColor(0x000000, 0);
  for (const el of live) {
    const i = SLOTS.indexOf(el.dataset.turn);
    const v = models[el.dataset.turn];
    for (const m of Object.values(models)) if (m.group) m.group.visible = m === v;
    renderer.setViewport(i * w, 0, w, h);
    renderer.setScissor(i * w, 0, w, h);
    const { length: L, width: W, height: H } = v.size;
    const r = 0.5 * Math.hypot(L, W, H);
    const halfV = (camera.fov * Math.PI) / 360;
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
    const d = (r * 1.02) / Math.sin(Math.min(halfV, halfH));
    const mid = H * 0.45;
    camera.position.set(Math.cos(yaw) * d, mid + d * 0.2, Math.sin(yaw) * d);
    camera.lookAt(0, mid, 0);
    renderer.clear();
    renderer.render(scene, camera);
  }
  renderer.setScissorTest(false);

  for (const el of live) {
    const i = SLOTS.indexOf(el.dataset.turn);
    const sw = Math.round(w * ratio);
    const sh = Math.round(h * ratio);
    if (el.width !== sw || el.height !== sh) {
      el.width = sw;
      el.height = sh;
    }
    const ctx = el.getContext('2d');
    ctx.clearRect(0, 0, sw, sh);
    ctx.drawImage(canvas, i * sw, 0, sw, sh, 0, 0, sw, sh);
    el.classList.add('is-live');
  }
}

const watcher = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver((entries) => {
    for (const e of entries) e.target.dataset.seen = e.isIntersecting ? '1' : '';
    visible = [...cards].some((el) => el.dataset.seen === '1');
  })
  : null;

/**
 * Starts the turning vehicles in every `canvas[data-turn]` inside `root` (the home cards). Call again after the
 * cards are redrawn: the new canvases are picked up and the old ones dropped.
 */
export async function mountTurntables(root, { reducedMotion = false } = {}) {
  if (reducedMotion || !watcher) return;
  for (const el of root.querySelectorAll('canvas[data-turn]')) {
    if (cards.has(el)) continue;
    cards.add(el);
    watcher.observe(el);
  }
  try {
    engine ??= await makeEngine();
  } catch {
    return; // No WebGL: the still pictures stay.
  }
  for (const el of cards) {
    const id = el.dataset.turn;
    if (models[id]) continue;
    models[id] = { ready: false };
    BUILD[id]().then((v) => {
      v.setBay?.(0);
      v.group.add(engine.shadowFor(v.size));
      engine.scene.add(v.group);
      models[id] = { ...v, group: v.group, size: v.size, ready: true };
    });
  }
  started ||= performance.now();
  if (!frame) frame = requestAnimationFrame(draw);
}
