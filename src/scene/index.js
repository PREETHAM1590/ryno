import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { M, setInk } from './kit.js';
import { buildBike } from './vehicles/bike.js';
import { buildTrike } from './vehicles/trike.js';
import { buildMini } from './vehicles/mini.js';
import { buildTruck } from './vehicles/truck.js';

export const BUILDERS = { bike: buildBike, trike: buildTrike, mini: buildMini, truck: buildTruck };

// Parking bays for the family line-up. z is the lane, x is where the vehicle stops.
const BAYS = {
  truck: { x: -0.9, z: -3.2 },
  mini: { x: -0.3, z: -0.5 },
  trike: { x: -0.5, z: 1.85 },
  bike: { x: -0.4, z: 3.75 },
};
const OFFSTAGE = 30;
const FRONT_YAW = 0.6;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
const backOut = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
// Past the limit the view follows the finger less and less, so the edge feels soft, not hard.
const rubber = (x, limit) => (x * limit) / (limit + Math.abs(x));

/** Renderer, studio lighting and a shadow-only floor, so vehicles sit directly on the page. */
export function createStudio(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.62;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfc8ba, 0.55));
  const key = new THREE.DirectionalLight(0xfff6ea, 1.75);
  key.position.set(4, 16, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 9, bottom: -9, near: 1, far: 50 });
  key.shadow.bias = -0.0002;
  key.shadow.blurSamples = 16;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 7;
  scene.add(key, key.target);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ opacity: 0.16 }),
  );
  floor.receiveShadow = true;
  scene.add(floor);
  return { renderer, scene };
}

export function initStage(canvas, { stage, reducedMotion = false, onThumbnails } = {}) {
  const { renderer, scene } = createStudio(canvas);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.2, 400);

  const fleet = {};
  Object.entries(BUILDERS).forEach(([id, build], i) => {
    const v = build();
    v.id = id;
    v.bay = BAYS[id];
    v.x = -OFFSTAGE;
    v.vel = 0;
    v.delay = reducedMotion ? 0 : 0.35 + i * 0.22;
    v.group.position.set(v.x, 0, v.bay.z);
    v.cargoT = 1;
    scene.add(v.group);
    fleet[id] = v;
  });

  const state = { selected: 'mini', bay: false, cargo: true, lights: false };
  const anim = { bay: 0, cargo: 1, lights: 0, mode: 0 };
  const orbit = { yaw: FRONT_YAW, pitch: 0, peekYaw: 0, peekPitch: 0, vel: 0, goal: null, dragging: false };
  const cur = { tgt: new THREE.Vector3(), yaw: 0, pitch: 0, dist: 0, sx: 0, sy: 0, ready: false };
  let width = 1;
  let height = 1;
  let progress = 0;
  let visible = true;

  /* ---------- Still images for the vehicle picker and the fare card ---------- */

  function renderThumbnails() {
    const out = {};
    const w = 720;
    const h = 450;
    const ratio = renderer.getPixelRatio();
    const shown = Object.values(fleet).map((v) => v.group.visible);
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    const cam = new THREE.PerspectiveCamera(24, w / h, 0.2, 200);
    for (const v of Object.values(fleet)) {
      for (const o of Object.values(fleet)) o.group.visible = o === v;
      v.group.position.set(0, 0, 0);
      const d = v.size.length * 1.35 + 2.4;
      const mid = v.size.height * 0.46;
      cam.position.set(Math.cos(0.72) * d, mid + d * 0.16, Math.sin(0.72) * d);
      cam.lookAt(0, mid, 0);
      renderer.render(scene, cam);
      out[v.id] = canvas.toDataURL('image/png');
      v.group.position.set(v.x, 0, v.bay.z);
    }
    Object.values(fleet).forEach((v, i) => { v.group.visible = shown[i]; });
    renderer.setPixelRatio(ratio);
    resize();
    return out;
  }

  /* ---------- Layout ---------- */

  function resize() {
    width = canvas.clientWidth || window.innerWidth;
    height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
  }

  function readScroll() {
    const rect = stage.getBoundingClientRect();
    const travel = rect.height - window.innerHeight;
    progress = travel > 0 ? clamp(-rect.top / travel, 0, 1) : 0;
  }

  /* ---------- Vehicles ---------- */

  function updateVehicles(dt, time) {
    const showroom = anim.mode > 0.5;
    for (const v of Object.values(fleet)) {
      if (v.delay > 0) {
        v.delay -= dt;
        continue;
      }
      const wanted = !showroom || v.id === state.selected;
      // Leaving vehicles drive out forwards and are quietly returned to the start line.
      if (!wanted && v.x > OFFSTAGE - 1.5) {
        v.x = -OFFSTAGE;
        v.vel = 0;
      }
      const target = wanted ? v.bay.x : v.x <= -OFFSTAGE + 0.01 ? -OFFSTAGE : OFFSTAGE;

      // Critically damped spring: accelerates away, brakes into the bay, never overshoots.
      const before = v.x;
      const omega = 2 / (wanted ? 0.62 : 0.8);
      const k = omega * dt;
      const decay = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
      const delta = v.x - target;
      const temp = (v.vel + omega * delta) * dt;
      const vel = (v.vel - omega * temp) * decay;
      v.x = target + (delta + temp) * decay;
      const accel = (vel - v.vel) / Math.max(dt, 1e-4);
      v.vel = vel;
      if (reducedMotion) {
        v.x = target;
        v.vel = 0;
      }

      const dx = v.x - before;
      for (const w of v.wheels) w.mesh.rotation.z += (w.dir * dx) / w.r;
      v.group.position.x = v.x;
      v.group.visible = Math.abs(v.x) < OFFSTAGE - 0.5;
      // Body pitches against the suspension under braking and acceleration.
      const pitch = clamp(-accel * 0.0016, -0.022, 0.022) * (v.id === 'bike' ? 0.4 : 1);
      v.group.rotation.z += (pitch - v.group.rotation.z) * ease(dt, 9);
      v.group.position.y = Math.abs(v.vel) > 0.3 ? Math.sin(time * 19 + v.bay.z) * 0.0025 : 0;

      // Load bay, cargo and lamps
      const mine = showroom ? v.id === state.selected : true;
      v.setBay(mine ? anim.bay : 0);
      v.cargoT += ((state.cargo ? 1 : 0) - v.cargoT) * ease(dt, 3.2);
      const n = v.cargo.length;
      v.cargo.forEach((item, i) => {
        const t = clamp(v.cargoT * 1.7 - (0.7 * i) / n, 0, 1);
        item.visible = t > 0.01;
        item.scale.setScalar(reducedMotion ? Math.round(t) : backOut(t));
        item.position.y = item.userData.rest + (1 - t) * 0.22;
      });
      for (const f of v.flares) f.material.opacity = anim.lights * 0.9;
    }
    M.lens.emissiveIntensity = anim.lights * 2.6;
    M.tail.emissiveIntensity = anim.lights * 1.5;
  }

  /* ---------- Camera ---------- */

  function updateCamera(dt) {
    const aspect = width / height;
    const portrait = aspect < 0.85;
    const v = fleet[state.selected];
    const m = anim.mode;

    // Line-up shot
    const fit = clamp(1.72 / aspect, 1, 3.4);
    const lineYaw = (portrait ? 1.02 : 0.5) + rubber(orbit.peekYaw, 0.55);
    const linePitch = (portrait ? 0.2 : 0.13) + rubber(orbit.peekPitch, 0.16);
    const lineDist = portrait ? 21.5 * clamp(0.56 / aspect, 1, 1.6) : 21 * fit;
    // Showroom shot
    const showDist = (v.size.length * 1.5 + v.size.height * 0.8 + 2.6) * (portrait ? clamp(0.7 / aspect, 1.15, 1.9) : clamp(1.5 / aspect, 1, 1.5));
    const showPitch = clamp(0.14 + orbit.pitch, 0.02, 1.0);

    const tgt = new THREE.Vector3(0.2, 1.05, 0).lerp(new THREE.Vector3(v.bay.x, v.size.height * 0.44, v.bay.z), m);
    const yaw = lineYaw + (orbit.yaw - lineYaw) * m;
    const pitch = linePitch + (showPitch - linePitch) * m;
    const dist = lineDist + (showDist - lineDist) * m;
    const sx = (portrait ? 0 : 0.2) * m;
    const sy = (portrait ? 0.2 : 0.1) * (1 - m) + (portrait ? -0.2 : -0.02) * m;

    const k = cur.ready ? ease(dt, 6) : 1;
    cur.tgt.lerp(tgt, k);
    cur.yaw += (yaw - cur.yaw) * k;
    cur.pitch += (pitch - cur.pitch) * k;
    cur.dist += (dist - cur.dist) * k;
    cur.sx += (sx - cur.sx) * k;
    cur.sy += (sy - cur.sy) * k;
    cur.ready = true;

    camera.fov = portrait ? 34 : 28;
    camera.position.set(
      cur.tgt.x + cur.dist * Math.cos(cur.pitch) * Math.cos(cur.yaw),
      cur.tgt.y + cur.dist * Math.sin(cur.pitch),
      cur.tgt.z + cur.dist * Math.cos(cur.pitch) * Math.sin(cur.yaw),
    );
    camera.lookAt(cur.tgt);
    camera.setViewOffset(width, height, -cur.sx * width, -cur.sy * height, width, height);
  }

  function updateOrbit(dt) {
    if (orbit.dragging) return;
    // Line-up: the peek springs home. Showroom: a flick carries on and coasts to rest.
    orbit.peekYaw += (0 - orbit.peekYaw) * ease(dt, 5);
    orbit.peekPitch += (0 - orbit.peekPitch) * ease(dt, 5);
    if (orbit.goal !== null) {
      const d = Math.atan2(Math.sin(orbit.goal - orbit.yaw), Math.cos(orbit.goal - orbit.yaw));
      orbit.yaw += d * ease(dt, 3.4);
      orbit.vel = 0;
      if (Math.abs(d) < 0.004) orbit.goal = null;
    } else {
      orbit.yaw += orbit.vel * dt;
      orbit.vel *= Math.exp(-dt * 2.6);
    }
  }

  /* ---------- Pointer: 1:1 drag with velocity handoff ---------- */

  let last = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    orbit.dragging = true;
    orbit.goal = null;
    orbit.vel = 0;
    last = { x: e.clientX, y: e.clientY, t: performance.now() };
    canvas.classList.add('is-grabbing');
    stage.dispatchEvent(new CustomEvent('stage-grab'));
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!orbit.dragging) return;
    const now = performance.now();
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    const yawStep = (dx / width) * 3.4;
    if (anim.mode > 0.5) {
      orbit.yaw += yawStep;
      orbit.pitch = clamp(orbit.pitch + (dy / height) * 1.6, -0.12, 0.8);
      const sample = yawStep / Math.max((now - last.t) / 1000, 0.008);
      orbit.vel = orbit.vel * 0.5 + sample * 0.5;
    } else {
      orbit.peekYaw += yawStep;
      orbit.peekPitch += (dy / height) * 1.2;
    }
    last = { x: e.clientX, y: e.clientY, t: now };
  });
  const release = () => {
    if (!orbit.dragging) return;
    orbit.dragging = false;
    canvas.classList.remove('is-grabbing');
    if (last && performance.now() - last.t > 90) orbit.vel = 0; // held still before letting go
    orbit.vel = clamp(orbit.vel, -9, 9);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    orbit.goal = (orbit.goal ?? orbit.yaw) + (e.key === 'ArrowLeft' ? 0.5 : -0.5);
    e.preventDefault();
  });

  /* ---------- Loop ---------- */

  let then = performance.now();
  let time = 0;
  let started = false;

  function frame(now) {
    requestAnimationFrame(frame);
    // Slow frames are simulated in several short steps, so the motion keeps real time on a weak GPU.
    const elapsed = Math.min((now - then) / 1000, 0.3);
    then = now;
    if (!visible) return;
    readScroll();
    const mode = smoothstep(0.3, 0.72, progress);
    anim.mode = reducedMotion ? Math.round(mode) : mode;
    const steps = Math.max(1, Math.ceil(elapsed / 0.05));
    const dt = elapsed / steps;
    for (let i = 0; i < steps; i++) {
      time += dt;
      anim.bay += ((state.bay ? 1 : 0) - anim.bay) * ease(dt, reducedMotion ? 60 : 4.5);
      anim.lights += ((state.lights ? 1 : 0) - anim.lights) * ease(dt, 10);
      updateOrbit(dt);
      updateVehicles(dt, time);
      updateCamera(dt);
    }
    renderer.render(scene, camera);
    if (!started) {
      started = true;
      canvas.dispatchEvent(new CustomEvent('scene-ready', { bubbles: true }));
    }
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(canvas);
  resize();
  // Nothing is on stage until each vehicle's cue to drive in.
  for (const v of Object.values(fleet)) v.group.visible = false;
  onThumbnails?.(renderThumbnails());
  requestAnimationFrame(frame);

  return {
    select(id) {
      if (!fleet[id] || id === state.selected) return;
      state.selected = id;
      orbit.goal = state.bay ? fleet[id].bayYaw : FRONT_YAW;
      orbit.pitch = 0;
    },
    setBay(open) {
      state.bay = open;
      // Bring the load bay round to face the viewer when it opens.
      if (open && anim.mode > 0.5) orbit.goal = fleet[state.selected].bayYaw;
    },
    setCargo(on) { state.cargo = on; },
    setLights(on) { state.lights = on; },
    setPaint(paint, ink) {
      M.paint.color.set(paint);
      setInk(ink);
    },
    /** Fresh still images of every vehicle in its current paint, with the stage redrawn straight after. */
    snapshots() {
      const out = renderThumbnails();
      renderer.render(scene, camera);
      return out;
    },
    get selected() { return state.selected; },
  };
}
