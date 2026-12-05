import * as THREE from 'three';
import { createStudio } from './studio.js';
import { M, setInk } from './kit.js';
import { buildBike } from './vehicles/bike.js';
import { buildTrike } from './vehicles/trike.js';
import { buildMini } from './vehicles/mini.js';
import { buildTruck } from './vehicles/truck.js';
import { buildHelper } from './helper.js';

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
const outCubic = (t) => 1 - (1 - t) ** 3;
// Past the limit the view follows the finger less and less, so the edge feels soft, not hard.
const rubber = (x, limit) => (x * limit) / (limit + Math.abs(x));
/** Moves a value towards its goal and reports whether it is still on the way. */
const settle = (obj, key, goal, k) => {
  const d = goal - obj[key];
  if (Math.abs(d) < 0.003) {
    obj[key] = goal;
    return false;
  }
  obj[key] += d * k;
  return true;
};

function poolTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(40, 64, 4, 96, 64, 150);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.32)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  // Fade the far and side edges so the pool never shows the quad it is drawn on.
  ctx.globalCompositeOperation = 'destination-in';
  const edge = ctx.createRadialGradient(128, 64, 30, 128, 64, 128);
  edge.addColorStop(0, 'rgba(0,0,0,1)');
  edge.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(128, 64);
  ctx.scale(1, 0.5);
  ctx.translate(-128, -64);
  ctx.fillStyle = edge;
  ctx.fillRect(-64, -128, 384, 384);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function initStage(canvas, { stage, rig = null, reducedMotion = false, onThumbnails, onGame } = {}) {
  const studio = createStudio(canvas);
  const { renderer, scene } = studio;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.2, 400);
  const rigCam = new THREE.PerspectiveCamera(26, 1, 0.2, 200);
  const poolMap = poolTexture();

  const fleet = {};
  Object.entries(BUILDERS).forEach(([id, build], i) => {
    const v = build();
    v.id = id;
    v.bay = BAYS[id];
    v.x = -OFFSTAGE;
    v.vel = 0;
    v.delay = reducedMotion ? 0 : 0.35 + i * 0.22;
    v.group.position.set(v.x, 0, v.bay.z);
    v.rearX = v.rearX ?? -v.size.length / 2;
    prepareCargo(v);

    // Headlamp light on the road ahead.
    v.pool = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: poolMap, color: 0xffe0ad, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    v.pool.scale.set(7, 1, id === 'bike' ? 2.4 : v.size.width + 2.4);
    v.pool.position.set(v.size.length / 2 + 3.1, 0.02, 0);
    v.pool.renderOrder = 3;
    v.pool.userData.dynamic = true;
    v.group.add(v.pool);

    scene.add(v.group);
    fleet[id] = v;
  });
  const all = Object.values(fleet);

  const helper = buildHelper();
  helper.group.visible = false;
  scene.add(helper.group);

  const state = { selected: 'mini', bay: false, lights: false, night: false };
  const anim = { bay: 0, lights: 0, night: 0, mode: 0, game: 0 };
  const orbit = { yaw: FRONT_YAW, pitch: 0, peekYaw: 0, peekPitch: 0, vel: 0, goal: null, dragging: false };
  const cur = { tgt: new THREE.Vector3(), yaw: 0, pitch: 0, dist: 0, sx: 0, sy: 0, ready: false };
  const game = { on: false, done: false, t0: null, seconds: 0 };
  const hover = { x: 0, y: 0, moved: false, index: -1 };
  // The fare card's own view of the selected vehicle.
  const card = { id: null, yaw: 0, pitch: 0, vel: 0, goal: null, dragging: false, x: 0, helper: 0, fill: 1, wantHelper: false, dirty: true, w: 1, h: 1 };
  let width = 1;
  let height = 1;
  let progress = 0;
  let visible = true;
  let cardVisible = false;
  let target = 'stage';
  let time = 0;

  /* ---------- Cargo: where each item rides, and where it waits on the ground ---------- */

  function prepareCargo(v) {
    const n = v.cargo.length;
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    let foot = 0.3;
    v.homes = v.cargo.map((item, i) => {
      item.userData.cargoIndex = i;
      box.setFromObject(item).getSize(size);
      foot = Math.max(foot, size.x, size.z);
      return { pos: item.position.clone(), ry: item.rotation.y };
    });
    // An item rests on whatever sits directly beneath it, so that goes in first.
    v.support = v.homes.map((a, i) => v.homes
      .map((b, j) => (j !== i && b.pos.y < a.pos.y - 0.04 && Math.abs(a.pos.x - b.pos.x) < 0.42 && Math.abs(a.pos.z - b.pos.z) < 0.42 ? j : -1))
      .filter((j) => j >= 0));
    const gap = foot + 0.12;
    const cols = clamp(Math.ceil(Math.sqrt(n * 1.3)), 2, 6);
    const rows = Math.ceil(n / cols);
    v.yard = v.homes.map((home, i) => ({
      pos: new THREE.Vector3(v.rearX - 0.85 - Math.floor(i / cols) * gap, 0, ((i % cols) - (Math.min(cols, n) - 1) / 2) * gap + 0.35),
      ry: home.ry + (((i * 37) % 7) - 3) * 0.07,
    }));
    v.yardDepth = 0.85 + rows * gap;
    v.g = new Array(n).fill(1); // 0 on the ground, 1 riding
    v.gGoal = new Array(n).fill(1);
    v.wait = new Array(n).fill(0);
    v.pop = new Array(n).fill(1); // fare card: 0 hidden, 1 shown
  }

  const from = new THREE.Vector3();
  const door = new THREE.Vector3();
  function poseCargo(v, i, g) {
    const item = v.cargo[i];
    const home = v.homes[i];
    const yard = v.yard[i];
    if (g >= 1) {
      item.position.copy(home.pos);
      item.rotation.y = home.ry;
      return;
    }
    // Up off the ground to the mouth of the bay, then pushed in. A bike's box is filled from above.
    if (v.id === 'bike') door.copy(home.pos).setY(home.pos.y + 0.42);
    else door.set(v.rearX - 0.28, home.pos.y + 0.05, home.pos.z);
    if (g < 0.62) {
      const t = smoothstep(0, 1, g / 0.62);
      item.position.copy(from.copy(yard.pos)).lerp(door, t);
      item.position.y += Math.sin(Math.PI * t) * 0.34;
    } else {
      item.position.copy(door).lerp(home.pos, outCubic((g - 0.62) / 0.38));
    }
    item.rotation.y = yard.ry + (home.ry - yard.ry) * smoothstep(0, 0.7, g);
  }

  function homeCargo(v) {
    v.cargo.forEach((item, i) => {
      poseCargo(v, i, 1);
      item.visible = true;
      item.scale.setScalar(1);
    });
  }

  /* ---------- Still images for the vehicle picker ---------- */

  function renderThumbnails() {
    const out = {};
    const w = 720;
    const h = 450;
    const ratio = renderer.getPixelRatio();
    const shown = all.map((v) => v.group.visible);
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    const cam = new THREE.PerspectiveCamera(24, w / h, 0.2, 200);
    for (const v of all) {
      for (const o of all) o.group.visible = o === v;
      v.group.position.set(0, 0, 0);
      homeCargo(v);
      v.pool.visible = false; // cropped by the picture's edge, the pool would show as a band
      v.setBay(0);
      const d = v.size.length * 1.35 + 2.4;
      const mid = v.size.height * 0.46;
      cam.position.set(Math.cos(0.72) * d, mid + d * 0.16, Math.sin(0.72) * d);
      cam.lookAt(0, mid, 0);
      renderer.render(scene, cam);
      out[v.id] = canvas.toDataURL('image/png');
      v.group.position.set(v.x, 0, v.bay.z);
    }
    all.forEach((v, i) => { v.group.visible = shown[i]; });
    renderer.setPixelRatio(ratio);
    applySize();
    card.dirty = true;
    return out;
  }

  /* ---------- Layout ---------- */

  function applySize() {
    if (target === 'card') renderer.setSize(card.w, card.h, false);
    else renderer.setSize(width, height, false);
  }

  function resize() {
    width = canvas.clientWidth || window.innerWidth;
    height = canvas.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    if (target === 'stage') applySize();
  }

  function resizeCard() {
    card.w = Math.max(1, rig.clientWidth);
    card.h = Math.max(1, rig.clientHeight);
    const ratio = renderer.getPixelRatio();
    rig.width = Math.round(card.w * ratio);
    rig.height = Math.round(card.h * ratio);
    rigCam.aspect = card.w / card.h;
    rigCam.updateProjectionMatrix();
    if (target === 'card') applySize();
    card.dirty = true;
  }

  function readScroll() {
    const rect = stage.getBoundingClientRect();
    const travel = rect.height - window.innerHeight;
    progress = travel > 0 ? clamp(-rect.top / travel, 0, 1) : 0;
  }

  /* ---------- Shared: lamps, night, load bay ---------- */

  function updateShared(dt) {
    let busy = settle(anim, 'bay', state.bay ? 1 : 0, ease(dt, reducedMotion ? 60 : 4.5));
    busy = settle(anim, 'lights', state.lights ? 1 : 0, ease(dt, 10)) || busy;
    busy = settle(anim, 'night', state.night ? 1 : 0, ease(dt, reducedMotion ? 60 : 5)) || busy;
    applyLights();
    return busy;
  }

  function applyLights() {
    studio.setNight(anim.night);
    M.lens.emissiveIntensity = anim.lights * 2.6;
    M.tail.emissiveIntensity = anim.lights * 1.5;
    const pool = anim.lights * (0.1 + 0.42 * anim.night);
    for (const v of all) {
      for (const f of v.flares) f.material.opacity = anim.lights * 0.9;
      v.pool.material.opacity = pool;
      v.pool.visible = pool > 0.01;
    }
  }

  /* ---------- Vehicles ---------- */

  function updateVehicles(dt) {
    const showroom = anim.mode > 0.5;
    for (const v of all) {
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
      const goal = wanted ? v.bay.x : v.x <= -OFFSTAGE + 0.01 ? -OFFSTAGE : OFFSTAGE;

      // Critically damped spring: accelerates away, brakes into the bay, never overshoots.
      const before = v.x;
      const omega = 2 / (wanted ? 0.62 : 0.8);
      const k = omega * dt;
      const decay = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
      const delta = v.x - goal;
      const temp = (v.vel + omega * delta) * dt;
      const vel = (v.vel - omega * temp) * decay;
      v.x = goal + (delta + temp) * decay;
      const accel = (vel - v.vel) / Math.max(dt, 1e-4);
      v.vel = vel;
      if (reducedMotion) {
        v.x = goal;
        v.vel = 0;
      }

      const dx = v.x - before;
      for (const w of v.wheels) w.mesh.rotation.z += (w.dir * dx) / w.r;
      v.group.position.set(v.x, 0, v.bay.z);
      v.group.visible = Math.abs(v.x) < OFFSTAGE - 0.5;
      // Body pitches against the suspension under braking and acceleration.
      const pitch = clamp(-accel * 0.0016, -0.022, 0.022) * (v.id === 'bike' ? 0.4 : 1);
      v.group.rotation.z += (pitch - v.group.rotation.z) * ease(dt, 9);
      v.group.position.y = Math.abs(v.vel) > 0.3 ? Math.sin(time * 19 + v.bay.z) * 0.0025 : 0;

      const mine = showroom ? v.id === state.selected : true;
      v.setBay(mine ? anim.bay : 0);
    }
  }

  /* ---------- Loading game: the cargo waits on the ground and is put aboard one tap at a time ---------- */

  function report() {
    const v = fleet[state.selected];
    onGame?.({
      on: game.on,
      done: game.done,
      loaded: v.gGoal.filter((g) => g === 1).length,
      total: v.cargo.length,
      seconds: game.seconds,
    });
  }

  function queueLoad(v, i, wait, gap) {
    if (v.gGoal[i] === 1) return wait;
    for (const j of v.support[i]) wait = queueLoad(v, j, wait, gap);
    v.gGoal[i] = 1;
    v.wait[i] = wait;
    return wait + gap;
  }

  /** Puts the given items aboard one after another, each after whatever it rests on. */
  function loadItems(indices, gap = 0.14) {
    const v = fleet[state.selected];
    if (!game.on || game.done) return;
    let wait = 0;
    for (const i of indices) wait = queueLoad(v, i, wait, gap);
    if (wait === 0) return;
    if (game.t0 === null) game.t0 = time;
    report();
  }
  const loadItem = (i) => loadItems([i]);

  function stopGame() {
    if (!game.on && !game.done) return;
    const v = fleet[state.selected];
    game.on = false;
    game.done = false;
    v.gGoal.forEach((g, i) => {
      if (g === 1) return;
      v.gGoal[i] = 1;
      v.wait[i] = i * 0.03;
    });
    hover.index = -1;
    canvas.classList.remove('is-pointing');
    report();
  }

  function updateGame(dt) {
    for (const v of all) {
      const playing = game.on && v.id === state.selected;
      v.cargo.forEach((item, i) => {
        if (v.g[i] !== v.gGoal[i]) {
          if (v.wait[i] > 0) v.wait[i] -= dt;
          else if (reducedMotion) v.g[i] = v.gGoal[i];
          else v.g[i] = clamp(v.g[i] + Math.sign(v.gGoal[i] - v.g[i]) * (dt / 0.72), 0, 1);
        }
        poseCargo(v, i, v.g[i]);
        item.visible = true;
        item.scale.setScalar(playing && i === hover.index && v.gGoal[i] === 0 ? 1.07 : 1);
      });
    }
    settle(anim, 'game', game.on ? 1 : 0, ease(dt, 4));
    const v = fleet[state.selected];
    if (game.on && !game.done && game.t0 !== null && v.g.every((g) => g >= 1)) {
      game.done = true;
      game.on = false;
      game.seconds = time - game.t0;
      hover.index = -1;
      canvas.classList.remove('is-pointing');
      report();
    }
  }

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function cargoAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    camera.updateMatrixWorld();
    ray.setFromCamera(ndc, camera);
    const [hit] = ray.intersectObjects(fleet[state.selected].cargo, true);
    if (!hit) return -1;
    let o = hit.object;
    while (o && o.userData.cargoIndex === undefined) o = o.parent;
    return o ? o.userData.cargoIndex : -1;
  }

  /* ---------- Camera ---------- */

  function updateCamera(dt) {
    const aspect = width / height;
    const portrait = aspect < 0.85;
    const v = fleet[state.selected];
    const m = anim.mode;
    const play = anim.game;

    // Line-up shot
    const fit = clamp(1.72 / aspect, 1, 3.4);
    const lineYaw = (portrait ? 1.02 : 0.5) + rubber(orbit.peekYaw, 0.55);
    const linePitch = (portrait ? 0.2 : 0.13) + rubber(orbit.peekPitch, 0.16);
    const lineDist = portrait ? 21.5 * clamp(0.56 / aspect, 1, 1.6) : 21 * fit;
    // Showroom shot. During the loading game it pulls back to take in the cargo on the ground.
    const reach = v.size.length + v.yardDepth * play;
    const showDist = (reach * 1.5 + v.size.height * 0.8 + 2.6) * (portrait ? clamp(0.7 / aspect, 1.15, 1.9) : clamp(1.5 / aspect, 1, 1.5));
    const showPitch = clamp(0.14 + 0.1 * play + orbit.pitch, 0.02, 1.0);

    const tgt = new THREE.Vector3(0.2, 1.05, 0).lerp(new THREE.Vector3(v.bay.x - v.yardDepth * 0.5 * play, v.size.height * (0.44 - 0.1 * play), v.bay.z), m);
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

  /** Coasting and turning to a goal, for either view. Reports whether the view is still moving. */
  function updateOrbit(o, dt) {
    if (o.dragging) return true;
    if (o.goal !== null) {
      const d = Math.atan2(Math.sin(o.goal - o.yaw), Math.cos(o.goal - o.yaw));
      o.yaw += d * ease(dt, 3.4);
      o.vel = 0;
      if (Math.abs(d) < 0.004 || reducedMotion) {
        o.yaw = o.goal;
        o.goal = null;
      }
      return true;
    }
    if (Math.abs(o.vel) < 0.01) return false;
    o.yaw += o.vel * dt;
    o.vel *= Math.exp(-dt * 2.6);
    return true;
  }

  /* ---------- Pointer: 1:1 drag with velocity handoff ---------- */

  function dragToTurn(el, o, { size, live, onGrab, onTap, onHover }) {
    let last = null;
    let start = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      o.dragging = true;
      o.goal = null;
      o.vel = 0;
      last = { x: e.clientX, y: e.clientY, t: performance.now() };
      start = { x: e.clientX, y: e.clientY };
      el.classList.add('is-grabbing');
      onGrab?.();
    });
    el.addEventListener('pointermove', (e) => {
      if (!o.dragging) {
        onHover?.(e);
        return;
      }
      const now = performance.now();
      const [w, h] = size();
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      const yawStep = (dx / w) * 3.4;
      if (live()) {
        o.yaw += yawStep;
        o.pitch = clamp(o.pitch + (dy / h) * 1.6, -0.12, 0.8);
        const sample = yawStep / Math.max((now - last.t) / 1000, 0.008);
        o.vel = o.vel * 0.5 + sample * 0.5;
      } else {
        o.peekYaw += yawStep;
        o.peekPitch += (dy / h) * 1.2;
      }
      last = { x: e.clientX, y: e.clientY, t: now };
    });
    const release = (e) => {
      if (!o.dragging) return;
      o.dragging = false;
      el.classList.remove('is-grabbing');
      if (last && performance.now() - last.t > 90) o.vel = 0; // held still before letting go
      o.vel = clamp(o.vel, -9, 9);
      if (e.type === 'pointerup' && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) onTap?.(e);
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      o.goal = (o.goal ?? o.yaw) + (e.key === 'ArrowLeft' ? 0.5 : -0.5);
      card.dirty = true;
      e.preventDefault();
    });
  }

  dragToTurn(canvas, orbit, {
    size: () => [width, height],
    live: () => anim.mode > 0.5,
    onGrab: () => stage.dispatchEvent(new CustomEvent('stage-grab')),
    onTap: (e) => {
      if (!game.on) return;
      const i = cargoAt(e.clientX, e.clientY);
      if (i >= 0) loadItem(i);
    },
    onHover: (e) => {
      hover.x = e.clientX;
      hover.y = e.clientY;
      hover.moved = true;
    },
  });
  canvas.addEventListener('keydown', (e) => {
    if (!game.on || (e.key !== ' ' && e.key !== 'Enter')) return;
    e.preventDefault();
    const next = fleet[state.selected].gGoal.indexOf(0);
    if (next >= 0) loadItem(next);
  });
  if (rig) dragToTurn(rig, card, { size: () => [card.w, card.h], live: () => true });

  /* ---------- Fare card: one vehicle, as full as the load slider says ---------- */

  const cardCtx = rig?.getContext('2d');

  function updateCard(dt) {
    const v = fleet[state.selected];
    let busy = false;
    const n = v.cargo.length;
    const want = clamp(Math.round(card.fill * n), 1, n);
    if (card.id !== v.id) {
      // A new vehicle rolls in already carrying the load, rear towards the viewer.
      if (card.id && !reducedMotion) card.x = -(v.size.length * 0.5 + 1.6);
      else card.yaw = v.bayYaw;
      card.id = v.id;
      card.goal = v.bayYaw;
      card.pitch = 0;
      v.pop.forEach((_, i) => { v.pop[i] = i < want ? 1 : 0; });
      busy = true;
    }
    const before = card.x;
    busy = settle(card, 'x', 0, reducedMotion ? 1 : ease(dt, 5)) || busy;
    for (const w of v.wheels) w.mesh.rotation.z += (w.dir * (card.x - before)) / w.r;
    for (let i = 0; i < n; i++) busy = settle(v.pop, i, i < want ? 1 : 0, reducedMotion ? 1 : ease(dt, 11)) || busy;
    busy = settle(card, 'helper', card.wantHelper ? 1 : 0, reducedMotion ? 1 : ease(dt, 4.5)) || busy;
    busy = updateOrbit(card, dt) || busy;
    return busy;
  }

  function drawCard() {
    const v = fleet[state.selected];
    const shown = all.map((o) => o.group.visible);
    for (const o of all) o.group.visible = o === v;
    v.group.position.set(card.x, 0, 0);
    v.group.rotation.z = 0;
    v.setBay(1);
    v.cargo.forEach((item, i) => {
      const p = v.pop[i];
      const s = Math.max(0, backOut(p));
      poseCargo(v, i, 1);
      item.position.y += (1 - p) * 0.14;
      item.scale.setScalar(s);
      item.visible = s > 0.02;
    });

    const h = card.helper;
    helper.group.visible = h > 0.01;
    helper.group.position.set(v.rearX - 0.95 - (1 - outCubic(h)) * 1.8, 0, 0.62);
    helper.group.rotation.y = -0.3;

    const reach = v.size.length + 1.5 * h;
    const dist = (reach * 1.42 + v.size.height * 0.8 + 2.1) * clamp(1.55 / rigCam.aspect, 1, 1.7);
    const pitch = clamp(0.2 + card.pitch, 0.03, 0.95);
    const tx = -0.7 * h;
    const ty = v.size.height * 0.42;
    rigCam.position.set(tx + dist * Math.cos(pitch) * Math.cos(card.yaw), ty + dist * Math.sin(pitch), dist * Math.cos(pitch) * Math.sin(card.yaw));
    rigCam.lookAt(tx, ty, 0);
    renderer.render(scene, rigCam);
    cardCtx.clearRect(0, 0, rig.width, rig.height);
    cardCtx.drawImage(renderer.domElement, 0, 0, rig.width, rig.height);

    helper.group.visible = false;
    v.group.position.set(v.x, 0, v.bay.z);
    all.forEach((o, i) => { o.group.visible = shown[i]; });
  }

  /* ---------- Loop ---------- */

  let then = performance.now();
  let started = false;

  function frame(now) {
    requestAnimationFrame(frame);
    // Slow frames are simulated in several short steps, so the motion keeps real time on a weak GPU.
    const elapsed = Math.min((now - then) / 1000, 0.3);
    then = now;
    // One renderer serves both views. The stage wins when both are on screen.
    const view = visible ? 'stage' : cardVisible ? 'card' : null;
    if (!view) return;
    if (view !== target) {
      target = view;
      applySize();
      card.dirty = true;
    }
    const steps = Math.max(1, Math.ceil(elapsed / 0.05));
    const dt = elapsed / steps;

    if (view === 'stage') {
      readScroll();
      const mode = smoothstep(0.3, 0.72, progress);
      anim.mode = reducedMotion ? Math.round(mode) : mode;
      if (game.on && anim.mode < 0.4) stopGame();
      if (hover.moved) {
        hover.moved = false;
        hover.index = game.on ? cargoAt(hover.x, hover.y) : -1;
        canvas.classList.toggle('is-pointing', hover.index >= 0 && fleet[state.selected].gGoal[hover.index] === 0);
      }
      for (let i = 0; i < steps; i++) {
        time += dt;
        updateShared(dt);
        // Line-up: the peek springs home. Showroom: a flick carries on and coasts to rest.
        if (!orbit.dragging) {
          orbit.peekYaw += (0 - orbit.peekYaw) * ease(dt, 5);
          orbit.peekPitch += (0 - orbit.peekPitch) * ease(dt, 5);
        }
        updateOrbit(orbit, dt);
        updateVehicles(dt);
        updateGame(dt);
        updateCamera(dt);
      }
      renderer.render(scene, camera);
    } else {
      let busy = card.dirty;
      card.dirty = false;
      for (let i = 0; i < steps; i++) {
        busy = updateShared(dt) || busy;
        busy = updateCard(dt) || busy;
      }
      if (busy) drawCard();
    }
    if (!started) {
      started = true;
      canvas.dispatchEvent(new CustomEvent('scene-ready', { bubbles: true }));
    }
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(canvas);
  resize();
  if (rig) {
    new ResizeObserver(resizeCard).observe(rig);
    new IntersectionObserver(([entry]) => { cardVisible = entry.isIntersecting; }).observe(rig);
    resizeCard();
  }
  // Nothing is on stage until each vehicle's cue to drive in.
  for (const v of all) v.group.visible = false;
  onThumbnails?.(renderThumbnails());
  requestAnimationFrame(frame);

  return {
    select(id) {
      if (!fleet[id] || id === state.selected) return;
      stopGame();
      state.selected = id;
      orbit.goal = state.bay ? fleet[id].bayYaw : FRONT_YAW;
      orbit.pitch = 0;
      card.dirty = true;
    },
    setBay(open) {
      state.bay = open;
      // Bring the load bay round to face the viewer when it opens.
      if (open && anim.mode > 0.5) orbit.goal = fleet[state.selected].bayYaw;
    },
    setLights(on) {
      state.lights = on;
      card.dirty = true;
    },
    setNight(on) {
      state.night = on;
      card.dirty = true;
    },
    setPaint(paint, ink) {
      M.paint.color.set(paint);
      setInk(ink);
      card.dirty = true;
    },
    /** Fare card: how full the vehicle is, 0 to 1, and whether a helper stands by. */
    setCard({ fill, helper: wantHelper }) {
      card.fill = fill;
      card.wantHelper = wantHelper;
      card.dirty = true;
    },
    /** Empties the selected vehicle onto the ground, ready to be loaded by hand. */
    startGame() {
      const v = fleet[state.selected];
      const n = v.cargo.length;
      game.on = true;
      game.done = false;
      game.t0 = null;
      game.seconds = 0;
      v.gGoal.fill(0);
      v.cargo.forEach((_, i) => { v.wait[i] = (n - 1 - i) * 0.035; });
      state.bay = true;
      orbit.goal = v.bayYaw;
      orbit.pitch = 0;
      report();
    },
    stopGame,
    loadNext() {
      const next = fleet[state.selected].gGoal.indexOf(0);
      if (next >= 0) loadItem(next);
    },
    loadAll() {
      loadItems(fleet[state.selected].cargo.map((_, i) => i), 0.07);
    },
    /** Fresh still images of every vehicle in its current paint and light, with the view redrawn straight after. */
    snapshots() {
      anim.night = state.night ? 1 : 0;
      anim.lights = state.lights ? 1 : 0;
      applyLights();
      const out = renderThumbnails();
      if (target === 'stage') renderer.render(scene, camera);
      return out;
    },
    get selected() { return state.selected; },
  };
}
