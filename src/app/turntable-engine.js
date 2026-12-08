// The home cards' vehicles turning slowly on the spot: one small WebGL renderer draws the four side by side and
// copies each into its card's canvas. The same engine runs in the fleet worker (fleet.worker.js) or, where the
// browser cannot draw 3D there, on the page (turntable.js). It draws only while a card is on screen, 30 times a second.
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
  // per frame (shadowFor(), below), where a shadow map would be redrawn for every vehicle on every frame.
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

/**
 * raf: the frame scheduler where it runs. idle: a quiet moment to wait for between models (on the page; in the
 * worker no wait is needed). onLive(id): a card has its first frame.
 */
export function createTurntables({ raf, idle = () => Promise.resolve(), onLive = () => {} }) {
  const cards = new Map(); // id → { slot, canvas, ctx, w, h, live }
  const models = {};
  let engine = null;
  let visible = false;
  let lastDraw = 0;
  let started = 0;
  let queue = null;
  let running = false;

  function draw(now) {
    raf(draw);
    if (!visible || !engine) return;
    // 30 frames a second is smooth for a slow turn and half the work of 60.
    if (now - lastDraw < 31) return;
    lastDraw = now;
    const { renderer, scene, camera, canvas } = engine;
    const yaw = START_YAW + ((now - started) / 1000 / TURN_SECONDS) * Math.PI * 2;

    const live = [...cards.values()].filter((c) => models[c.slot]?.ready && c.w && c.h);
    if (!live.length) return;
    // Every vehicle side by side in one canvas, each in its own slot, then copied out to the cards in one go.
    const { w, h } = live[0];
    const ratio = renderer.getPixelRatio();
    const n = SLOTS.length;
    if (canvas.width !== Math.round(w * n * ratio) || canvas.height !== Math.round(h * ratio)) {
      renderer.setSize(w * n, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    renderer.setScissorTest(true);
    renderer.setClearColor(0x000000, 0);
    for (const c of live) {
      const i = SLOTS.indexOf(c.slot);
      const v = models[c.slot];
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

    const sw = Math.round(w * ratio);
    const sh = Math.round(h * ratio);
    for (const [id, c] of cards) {
      if (!live.includes(c)) continue;
      const i = SLOTS.indexOf(c.slot);
      if (c.canvas.width !== sw || c.canvas.height !== sh) {
        c.canvas.width = sw;
        c.canvas.height = sh;
      }
      c.ctx ??= c.canvas.getContext('2d');
      c.ctx.clearRect(0, 0, sw, sh);
      c.ctx.drawImage(canvas, i * sw, 0, sw, sh, 0, 0, sw, sh);
      if (!c.live) {
        c.live = true;
        onLive(id);
      }
    }
  }

  /**
   * Builds the models one at a time, each in a quiet moment, so their cost never lands back to back. Each one's
   * shaders are compiled in the background and its textures uploaded before it is first drawn, so its first frame
   * is not a stall either.
   */
  async function build() {
    engine ??= await makeEngine();
    queue ??= (async () => {
      for (const slot of SLOTS) {
        if (models[slot]) continue;
        await idle();
        const v = await BUILD[slot]();
        v.setBay?.(0);
        v.group.add(engine.shadowFor(v.size));
        engine.scene.add(v.group);
        // Known but not ready: draw() keeps it hidden in the other cards' slots meanwhile.
        models[slot] = { group: v.group, ready: false };
        v.group.visible = true;
        try {
          await engine.renderer.compileAsync(v.group, engine.camera, engine.scene);
        } catch {}
        await idle();
        v.group.traverse((o) => {
          for (const m of [o.material ?? []].flat()) {
            for (const t of [m.map, m.normalMap, m.roughnessMap, m.alphaMap]) if (t) engine.renderer.initTexture(t);
          }
        });
        models[slot] = { group: v.group, size: v.size, ready: true };
      }
    })();
    started ||= performance.now();
    if (!running) {
      running = true;
      raf(draw);
    }
    return queue;
  }

  return {
    build,
    addCard(id, slot, canvas) {
      cards.set(id, { slot, canvas, ctx: null, w: 0, h: 0, live: false });
    },
    dropCard(id) {
      cards.delete(id);
    },
    size(id, w, h) {
      const c = cards.get(id);
      if (c) Object.assign(c, { w, h });
    },
    setVisible(v) {
      visible = v;
    },
  };
}
