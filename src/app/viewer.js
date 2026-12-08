// The 3D showroom: one of the website's vehicle models, live, on a turntable. Drag to turn it; open its load
// space, fill it, switch its lights on for night, or run its wheels. Draws only while it is on screen.
import { BRAND } from '../brand.js';

const BUILD = {
  bike: () => import('../scene/vehicles/bike.js').then((m) => m.buildBike()),
  trike: () => import('../scene/vehicles/trike.js').then((m) => m.buildTrike()),
  mini: () => import('../scene/vehicles/mini.js').then((m) => m.buildMini()),
  truck: () => import('../scene/vehicles/truck.js').then((m) => m.buildTruck()),
};
const FRONT_YAW = 0.72;
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);

export async function createShowroom(canvas, { reducedMotion = false } = {}) {
  const [THREE, { createStudio }, { M, setInk }] = await Promise.all([
    import('three'),
    import('../scene/studio.js'),
    import('../scene/kit.js'),
  ]);
  const studio = createStudio(canvas);
  const { renderer, scene } = studio;
  setInk(BRAND.accent);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.2, 200);
  const models = {};
  let v = null;
  let token = 0;

  const s = {
    yaw: FRONT_YAW, yawGoal: FRONT_YAW, spin: !reducedMotion, heldUntil: 0,
    bay: 0, bayGoal: 0, lights: 0, lightsGoal: 0, drive: false, load: 1,
  };

  function applyLoad() {
    if (!v?.cargo) return;
    const shown = Math.round(s.load * v.cargo.length);
    v.cargo.forEach((c, i) => {
      c.visible = i < shown;
    });
  }

  // Drag to turn: the turntable stops while held and for a few seconds after.
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, yaw: s.yawGoal };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    s.yawGoal = drag.yaw - ((e.clientX - drag.x) / Math.max(1, canvas.clientWidth)) * Math.PI * 1.6;
    s.heldUntil = performance.now() + 4000;
  });
  const release = () => {
    drag = null;
    s.heldUntil = performance.now() + 4000;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  let frame = 0;
  let last = 0;
  function loop(now) {
    frame = requestAnimationFrame(loop);
    if (!canvas.offsetParent || document.hidden || !v) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;

    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    if (s.spin && !drag && now > s.heldUntil && !s.bayGoal) s.yawGoal += dt * 0.35;
    s.yaw += (s.yawGoal - s.yaw) * ease(dt, 8);
    s.bay += (s.bayGoal - s.bay) * ease(dt, 6);
    v.setBay?.(s.bay);
    s.lights += (s.lightsGoal - s.lights) * ease(dt, 5);
    M.lens.emissiveIntensity = s.lights * 2.6;
    M.tail.emissiveIntensity = s.lights * 1.5;
    for (const f of v.flares ?? []) f.material.opacity = s.lights * 0.9;
    studio.setNight(s.lights);
    if (s.drive) for (const wh of v.wheels ?? []) wh.mesh.rotation.z += (wh.dir * 4.5 * dt) / wh.r;

    // Far enough that the whole vehicle fits at any turn, in whichever way of the stage is narrower.
    const { length: L, width: W, height: H } = v.size;
    const r = 0.5 * Math.hypot(L, W, H);
    const halfV = (camera.fov * Math.PI) / 360;
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
    const d = (r * 1.08) / Math.sin(Math.min(halfV, halfH));
    const mid = H * 0.45;
    camera.position.set(Math.cos(s.yaw) * d, mid + d * 0.22, Math.sin(s.yaw) * d);
    camera.lookAt(0, mid, 0);
    renderer.render(scene, camera);
  }

  return {
    /** Puts vehicle `id` on the turntable, from the front, lights off, bay shut, full. */
    async show(id) {
      const mine = ++token;
      models[id] ??= BUILD[id]();
      const next = await models[id];
      if (mine !== token) return;
      if (v) scene.remove(v.group);
      v = next;
      scene.add(v.group);
      Object.assign(s, { yaw: FRONT_YAW, yawGoal: FRONT_YAW, bay: 0, bayGoal: 0, drive: false, load: 1 });
      v.setBay?.(0);
      applyLoad();
      if (!frame) frame = requestAnimationFrame(loop);
    },
    /** Opens the load space and turns the vehicle to show it, or shuts it. */
    setBay(open) {
      s.bayGoal = open ? 1 : 0;
      if (open && v?.bayYaw != null) {
        // The shortest way round to the side the load space is seen from.
        const k = Math.round((s.yawGoal - v.bayYaw) / (Math.PI * 2));
        s.yawGoal = v.bayYaw + k * Math.PI * 2;
      }
    },
    setLights: (on) => (s.lightsGoal = on ? 1 : 0),
    setDrive: (on) => (s.drive = !!on),
    /** How full the load space is, 0 to 1, shown as the model's own cartons, sacks and crates. */
    setLoad(f) {
      s.load = Math.min(1, Math.max(0, f));
      applyLoad();
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    },
    resume() {
      if (!frame && v) frame = requestAnimationFrame(loop);
    },
  };
}
