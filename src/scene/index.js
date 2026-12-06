import * as THREE from 'three';
import { DRIVE, deliverBlock, liftable, planLoad, stepDrive } from './logic.js';
import { createStudio } from './studio.js';
import { M, setInk, place } from './kit.js';
import { buildItem, disposeItem } from './items.js';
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

export function initStage(canvas, { stage, rig = null, reducedMotion = false, onThumbnails, onCargo, onBay, onDelivery, onBlocked } = {}) {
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
    // The vehicle's own load is kept, to come back when a visitor's order is cleared or does not fit it.
    v.load = v.cargo[0].parent;
    v.baseCargo = v.cargo;
    v.baseHomes = v.homes.map((h) => ({ pos: h.pos.clone(), ry: h.ry }));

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

  const state = { selected: 'mini', bay: false, lights: false, night: false, phone: false };
  const anim = { bay: 0, lights: 0, night: 0, mode: 0, yard: 0, phone: 0 };
  const orbit = { yaw: FRONT_YAW, pitch: 0, peekYaw: 0, peekPitch: 0, vel: 0, goal: null, dragging: false };
  const cur = { tgt: new THREE.Vector3(), yaw: 0, pitch: 0, dist: 0, sx: 0, sy: 0, ready: false };
  // The box in hand while the visitor drags one on or off the vehicle.
  let drag = null;
  let held = null; // { v, i }: a box picked up by a tap, floating until a second tap puts it down
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  // The truck on its delivery run, if any.
  let delivery = null;
  const tmp = new THREE.Vector3();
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

  /**
   * Works out where each item rides and where it waits on the ground. `plan` is a visitor's order as packed by
   * order.js, which already knows what each item rests on; without one, the vehicle's own load is read as placed.
   */
  function prepareCargo(v, plan = null) {
    const n = v.cargo.length;
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    let foot = 0.3;
    v.homes = v.cargo.map((item, i) => {
      item.userData.cargoIndex = i;
      if (!plan) {
        box.setFromObject(item).getSize(size);
        foot = Math.max(foot, size.x, size.z);
      }
      return { pos: item.position.clone(), ry: item.rotation.y };
    });
    if (plan) {
      v.support = plan.map((p) => p.support);
      layYard(v, plan);
    } else {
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
    }
    // Where a fresh order waits, so the boxes can be set out again after a delivery.
    v.yardHome = v.yard.map((y) => ({ pos: y.pos.clone(), ry: y.ry }));
    // Every vehicle starts empty, its order on the ground beside it, for the visitor to load.
    v.g = new Array(n).fill(0); // 0 on the ground, 1 riding
    v.gGoal = new Array(n).fill(0);
    v.wait = new Array(n).fill(0);
    v.lift = new Array(n).fill(0); // 1 while the box floats, picked up by a tap
    v.hop = new Array(n).fill(null); // a box moving across the ground to where it was set down
    v.nudge = new Array(n).fill(0); // a shake, 1 fading to 0, for a box that cannot come out yet
    v.pop = new Array(n).fill(1); // fare card: 0 hidden, 1 shown
  }

  /**
   * A visitor's items set out on the ground behind the vehicle in rows across, each in its own space, so a sofa and
   * a parcel both get room. Long things lie across the row, which keeps the yard short.
   */
  function layYard(v, plan) {
    const span = Math.max(3.4, v.size.width + 1.9);
    const left = 0.35 - span / 2;
    let x = v.rearX - 0.7; // near edge of the current row
    let z = 0;
    let depth = 0;
    v.yard = plan.map((p, i) => {
      const across = p.fx > p.fz + 0.05 && p.fx <= span;
      const fx = across ? p.fz : p.fx;
      const fz = across ? p.fx : p.fz;
      if (z > 0 && z + fz > span) {
        x -= depth + 0.2;
        z = 0;
        depth = 0;
      }
      const pos = new THREE.Vector3(x - fx / 2, 0, left + z + fz / 2);
      z += fz + 0.16;
      depth = Math.max(depth, fx);
      const jitter = (((i * 37) % 7) - 3) * 0.05 * Math.min(1, 0.5 / Math.max(fx, fz));
      return { pos, ry: p.ry + (across ? Math.PI / 2 : 0) + jitter };
    });
    v.yardDepth = v.rearX - x + depth;
  }

  /** Swaps a vehicle's load for a visitor's packed order, or back to its own load when `plan` is null. */
  function setOrder(v, plan) {
    if (delivery?.v === v) cancelDelivery();
    if (state.selected === v.id) cancelBox();
    hover.index = -1;
    for (const item of v.cargo) {
      item.removeFromParent();
      if (v.cargo !== v.baseCargo) disposeItem(item);
    }
    if (plan) {
      const list = [];
      for (const p of plan) place(list, v.load, buildItem(p.id, p.pose), p.x, p.y, p.z, p.ry);
      v.cargo = list;
    } else {
      v.cargo = v.baseCargo;
      v.cargo.forEach((item, i) => {
        item.position.copy(v.baseHomes[i].pos);
        item.rotation.y = v.baseHomes[i].ry;
        item.scale.setScalar(1);
        item.visible = true;
        v.load.add(item);
      });
    }
    prepareCargo(v, plan);
    // In the fare card a new order pops in item by item.
    if (plan && card.id === v.id) v.pop.fill(0);
    card.dirty = true;
    if (state.selected === v.id) report();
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

  /**
   * The vehicle seen from straight above, front to the top, on a clear background with its own soft shadow:
   * the marker on the tracking map, turned there to face the way it drives.
   */
  function renderTopView(id, px = 192) {
    const v = fleet[id];
    const ratio = renderer.getPixelRatio();
    const shown = all.map((o) => o.group.visible);
    const helperShown = helper.group.visible;
    const pitch = v.group.rotation.z;
    renderer.setPixelRatio(1);
    renderer.setSize(px, px, false);
    for (const o of all) o.group.visible = o === v;
    helper.group.visible = false;
    v.group.position.set(0, 0, 0);
    v.group.rotation.z = 0;
    v.pool.visible = false;
    // Framed on the vehicle's own bounds (the light pool on the road left out), with room for the shadow.
    v.group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    v.group.traverseVisible((o) => {
      if (o.isMesh) box.expandByObject(o);
    });
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const fov = 18;
    const span = Math.max(s.x, s.z) * 1.14;
    const d = span / 2 / Math.tan((fov * Math.PI) / 360) + s.y;
    const cam = new THREE.PerspectiveCamera(fov, 1, 0.5, d + 10);
    cam.position.set(c.x, d, c.z);
    cam.up.set(1, 0, 0);
    cam.lookAt(c.x, 0, c.z);
    renderer.render(scene, cam);
    const url = canvas.toDataURL('image/png');
    v.group.rotation.z = pitch;
    v.group.position.set(v.x, 0, v.bay.z);
    all.forEach((o, i) => { o.group.visible = shown[i]; });
    helper.group.visible = helperShown;
    renderer.setPixelRatio(ratio);
    applySize();
    card.dirty = true;
    return url;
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
      // A truck on a delivery run is moved by updateDelivery, not by the spring. Its door still swings.
      if (v.driving) {
        v.setBay(anim.bay);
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

  /* ---------- Cargo by hand: boxes are dragged on and off, and a tap on the vehicle opens its door ---------- */

  function report() {
    const v = fleet[state.selected];
    onCargo?.({ loaded: v.gGoal.filter((g) => g === 1).length, total: v.cargo.length });
  }

  /** Puts the given items aboard one after another, each after whatever it rests on. */
  function loadItems(indices, gap = 0.14) {
    const v = fleet[state.selected];
    const moves = planLoad(v.support, v.gGoal, indices, gap);
    if (moves.length === 0) return;
    for (const { index, wait } of moves) {
      v.gGoal[index] = 1;
      v.wait[index] = wait;
    }
    report();
  }

  /** Whether the box can be lifted by hand right now. */
  function grabbable(v, i) {
    return liftable(v.support, v.gGoal, state.bay, i);
  }

  /** Opens or shuts the rear door. Opening turns the view round to the load bay. */
  function swingDoor(open) {
    state.bay = open;
    if (open && anim.mode > 0.5) orbit.goal = fleet[state.selected].bayYaw;
    onBay?.(open);
  }

  /** The vehicle's body as a box in the world, without its cargo or headlamp pool. */
  function hullOf(v) {
    v.group.updateMatrixWorld(true);
    const { length, width, height } = v.size;
    const box = new THREE.Box3(
      new THREE.Vector3(v.rearX - 0.2, 0, -width / 2 - 0.2),
      new THREE.Vector3(v.rearX + length + 0.2, height + 0.2, width / 2 + 0.2),
    );
    return box.applyMatrix4(v.group.matrixWorld);
  }

  /** The ray under a pointer, in world space. */
  function rayAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    camera.updateMatrixWorld();
    ray.setFromCamera(ndc, camera);
    return ray.ray;
  }

  /** Lets go of the box in hand where it is, as when the pointer leaves the view. */
  function cancelBox() {
    held = null;
    if (!drag) return;
    drag = null;
    canvas.classList.remove('is-grabbing');
  }

  /** Boxes can be handled at the yard, and at the drop point once the vehicle has stopped there. */
  function canHandle() {
    return !delivery || delivery.phase === 'arrived';
  }

  /**
   * Puts down the box picked up by a tap. On the vehicle a box from the ground goes aboard. On the ground it is set
   * down where the tap landed, within reach of the vehicle. A loaded box comes off through the door to get there.
   */
  function placeHeld(r, onHull) {
    const { v, i } = held;
    held = null;
    if (onHull) {
      if (v.gGoal[i] === 0) loadItems([i]);
      return;
    }
    const at = r.intersectPlane(groundPlane, new THREE.Vector3());
    if (!at) return;
    const local = v.group.worldToLocal(at).setY(0);
    // Not out of reach across the floor: within a few metres of the vehicle's middle.
    const mid = v.rearX + v.size.length / 2;
    const reach = v.size.length / 2 + 3.2;
    const dx = local.x - mid;
    const dist = Math.hypot(dx, local.z);
    if (dist > reach) local.set(mid + (dx / dist) * reach, 0, (local.z / dist) * reach);
    if (v.gGoal[i] === 0) v.hop[i] = { from: v.cargo[i].position.clone(), t: 0 };
    v.yard[i].pos.copy(local);
    if (v.gGoal[i] === 1) {
      v.gGoal[i] = 0;
      v.wait[i] = 0;
      report();
    }
  }

  /** Takes hold of the box under the pointer, if it can be lifted. Returns true when it did. */
  function pickBox(e) {
    if (!canHandle()) return false;
    const v = fleet[state.selected];
    const i = cargoAt(e.clientX, e.clientY);
    if (i < 0) return false;
    if (!grabbable(v, i)) {
      // A loaded box behind a shut door: the door opens. One with a box on top of it gives a little shake.
      if (!state.bay) swingDoor(true);
      else {
        v.nudge[i] = 1;
        onBlocked?.();
      }
      return true;
    }
    const pos = v.cargo[i].getWorldPosition(new THREE.Vector3());
    drag = {
      v,
      i,
      pos,
      x: e.clientX,
      y: e.clientY,
      moved: false,
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -pos.y),
      hull: hullOf(v),
    };
    // Boxes go in through the open door, so it opens as soon as one is lifted.
    if (!state.bay) {
      state.bay = true;
      onBay?.(true);
    }
    canvas.setPointerCapture(e.pointerId);
    return true;
  }

  function moveBox(e) {
    if (!drag) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.moved = true;
      held = null; // a drag takes over from a tap pick-up
      canvas.classList.add('is-grabbing');
    }
    rayAt(e.clientX, e.clientY).intersectPlane(drag.plane, drag.pos);
  }

  function dropBox(e) {
    if (!drag) return;
    const { v, i, pos, hull, moved } = drag;
    const item = v.cargo[i];
    drag = null;
    canvas.classList.remove('is-grabbing');
    if (!moved) {
      // A tap picks a box up: it floats until a second tap says where it goes. Tapping it again sets it back down.
      if (held && held.v === v && held.i === i) held = null;
      // With a box from the ground in the air, a tap on a box already aboard means "on the vehicle".
      else if (held && v.gGoal[held.i] === 0 && v.gGoal[i] === 1) placeHeld(null, true);
      else held = { v, i };
      return;
    }
    // Where it was let go, in the vehicle's own space. The ground pose starts from here.
    v.yard[i].pos.copy(v.group.worldToLocal(pos.clone()));
    v.yard[i].ry = item.rotation.y;
    if (rayAt(e.clientX, e.clientY).intersectsBox(hull)) {
      // Over the vehicle: a box from the ground goes aboard, one already loaded stays put.
      if (v.gGoal[i] === 0) {
        v.g[i] = 0;
        loadItems([i]);
      }
    } else {
      // Off the vehicle: a loaded box comes down and is set on the ground where it lands, not left in the air.
      v.yard[i].pos.y = 0;
      v.gGoal[i] = 0;
      v.wait[i] = 0;
      v.g[i] = 0;
      report();
    }
  }

  /** Keyboard unload: the last box that can be lifted comes down the ramp. */
  function unloadLast() {
    const v = fleet[state.selected];
    let last = -1;
    v.gGoal.forEach((g, i) => {
      if (g === 1 && grabbable(v, i)) last = i;
    });
    if (last < 0) return;
    v.gGoal[last] = 0;
    v.wait[last] = 0;
    report();
  }

  function updateGame(dt) {
    // Boxes unloaded at the drop point stay there: they are left behind when the vehicle heads back.
    const leaving = delivery && delivery.phase === 'returning' ? delivery.v : null;
    for (const v of all) {
      v.cargo.forEach((item, i) => {
        if (v.g[i] !== v.gGoal[i]) {
          if (v.wait[i] > 0) v.wait[i] -= dt;
          else if (reducedMotion) v.g[i] = v.gGoal[i];
          else v.g[i] = clamp(v.g[i] + Math.sign(v.gGoal[i] - v.g[i]) * (dt / 0.72), 0, 1);
        }
        poseCargo(v, i, v.g[i]);
        // Set down somewhere else on the ground: it hops across in a short arc.
        const hop = v.hop[i];
        if (hop) {
          hop.t = Math.min(1, hop.t + dt / (reducedMotion ? 0.01 : 0.45));
          tmp.copy(item.position);
          item.position.lerpVectors(hop.from, tmp, smoothstep(0, 1, hop.t));
          item.position.y += Math.sin(Math.PI * hop.t) * 0.3;
          if (hop.t >= 1) v.hop[i] = null;
        }
        // Picked up by a tap: it rises and bobs gently until it is put down.
        const up = held && held.v === v && held.i === i ? 1 : 0;
        v.lift[i] += (up - v.lift[i]) * ease(dt, 10);
        if (v.lift[i] > 0.001) item.position.y += v.lift[i] * (0.42 + (reducedMotion ? 0 : Math.sin(time * 5) * 0.04));
        // The box in hand follows the pointer.
        if (drag && drag.moved && drag.v === v && drag.i === i) item.position.copy(v.group.worldToLocal(tmp.copy(drag.pos)));
        if (v.nudge[i] > 0) {
          v.nudge[i] = Math.max(0, v.nudge[i] - dt * 2.5);
          if (!reducedMotion) item.rotation.y += Math.sin(v.nudge[i] * 30) * 0.08 * v.nudge[i];
        }
        // Boxes off the vehicle belong to loading and unloading: they show only for the vehicle in the showroom,
        // growing in as the view settles there, never in the opening line-up. Boxes aboard always ride along.
        const onGround = v.g[i] < 1 || v.gGoal[i] < 1;
        const show = onGround ? (v.id === state.selected ? smoothstep(0.6, 1, anim.mode) : 0) : 1;
        item.visible = show > 0.02 && !(leaving === v && v.gGoal[i] === 0);
        const lit = up || (v.id === state.selected && i === hover.index && grabbable(v, i));
        item.scale.setScalar((lit ? 1.07 : 1) * show);
      });
    }
    // The camera pulls back while any box for the selected vehicle is on the ground.
    settle(anim, 'yard', fleet[state.selected].gGoal.includes(0) ? 1 : 0, ease(dt, 4));
  }

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  /** Whether a mesh blocks the pointer: shown, and not a faint glow such as the headlamp pool or a beam. */
  function solid(mesh, v) {
    if (mesh === v.pool) return false;
    const m = mesh.material;
    if (m && !Array.isArray(m) && m.transparent && m.opacity < 0.35) return false;
    for (let o = mesh; o && o !== v.group; o = o.parent) if (!o.visible) return false;
    return true;
  }
  function cargoAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    camera.updateMatrixWorld();
    ray.setFromCamera(ndc, camera);
    // The first solid thing under the pointer counts, so a box hidden behind the vehicle is not under it. A box that
    // can be lifted just behind the edge that was touched (a tailgate, a side rail) still counts: fingers are wide.
    const v = fleet[state.selected];
    let front = null;
    for (const hit of ray.intersectObject(v.group, true)) {
      if (!solid(hit.object, v)) continue;
      let o = hit.object;
      while (o && o !== v.group && o.userData.cargoIndex === undefined) o = o.parent;
      const i = o && o.userData.cargoIndex !== undefined ? o.userData.cargoIndex : -1;
      if (front === null) {
        if (i >= 0) return i;
        front = hit.distance;
        // In the yard a tap on the tailgate or doors means them: it shuts them, it does not reach for a box.
        if (!delivery) return -1;
      } else if (hit.distance > front + 0.5) return -1;
      else if (i >= 0 && grabbable(v, i)) return i;
    }
    return -1;
  }

  /* ---------- Delivery: the loaded truck drives out to the drop point, and can be paused ---------- */

  let runScale = 1;

  // Reported to the page: where the truck is, how far along, and its speed as a share of cruise.
  function emitDelivery(event) {
    const d = delivery;
    const phase = !d ? 'idle' : d.paused && d.phase !== 'arrived' ? 'paused' : d.phase;
    onDelivery?.({ phase, progress: d ? d.pos / DRIVE.distance : 0, speed: d ? d.speed / DRIVE.cruise : 0, event });
  }

  /** Sends the selected vehicle out, once everything is aboard and the visitor has shut the load space. */
  function startDelivery() {
    const v = fleet[state.selected];
    if (delivery || anim.mode < 0.5) return false;
    // It leaves only full and with the door shut: the visitor closes the door, the page asks them to.
    if (deliverBlock(v.gGoal, state.bay)) return false;
    cancelBox();
    delivery = { v, phase: 'waiting', pos: 0, speed: 0, heading: 1, paused: false, wait: 0.9 };
    v.driving = true;
    emitDelivery();
    return true;
  }

  function updateDelivery(frameDt) {
    const d = delivery;
    if (!d) return;
    // Full speed runs the whole trip faster: the waiting, the drive and the way back.
    const dt = frameDt * runScale;
    const v = d.v;
    const before = v.x;
    let event = null;
    if (d.phase === 'waiting') {
      if (!d.paused) d.wait -= dt;
      if (d.wait <= 0) d.phase = 'driving';
    } else if (d.phase === 'driving' || d.phase === 'returning') {
      const s = stepDrive(d, dt);
      d.pos = s.pos;
      d.speed = s.speed;
      if (s.arrived) {
        d.speed = 0;
        d.heading = 0;
        if (d.phase === 'driving') {
          d.phase = 'arrived';
          event = 'arrived';
          // At the drop point the door opens and the view turns to it, ready to unload.
          swingDoor(true);
        } else event = 'returned';
      }
    }
    v.x = v.bay.x + d.pos;
    v.vel = d.speed;
    const dx = v.x - before;
    for (const w of v.wheels) w.mesh.rotation.z += (w.dir * dx) / w.r;
    v.group.position.set(v.x, 0, v.bay.z);
    v.group.visible = true;
    v.group.position.y = d.speed > 0.3 ? Math.sin(time * 19 + v.bay.z) * 0.0025 : 0;
    if (event === 'returned') {
      delivery = null;
      v.driving = false;
      v.vel = 0;
      // Back at the yard, the next order is waiting on the ground. Anything left aboard is taken off for it.
      v.cargo.forEach((_, i) => {
        v.yard[i].pos.copy(v.yardHome[i].pos);
        v.yard[i].ry = v.yardHome[i].ry;
        v.g[i] = 0;
        v.gGoal[i] = 0;
        v.wait[i] = 0;
        v.hop[i] = null;
      });
      report();
    }
    emitDelivery(event);
  }

  /** Stops a run that is under way, for example when another vehicle is picked. The truck is left to roll on its own. */
  function cancelDelivery() {
    if (!delivery) return;
    delivery.v.driving = false;
    delivery = null;
    emitDelivery('cancelled');
  }

  /* ---------- Camera ---------- */

  function updateCamera(dt) {
    const aspect = width / height;
    const portrait = aspect < 0.85;
    const v = fleet[state.selected];
    const m = anim.mode;
    const play = anim.yard;

    // Line-up shot
    const fit = clamp(1.72 / aspect, 1, 3.4);
    const lineYaw = (portrait ? 1.02 : 0.5) + rubber(orbit.peekYaw, 0.55);
    const linePitch = (portrait ? 0.2 : 0.13) + rubber(orbit.peekPitch, 0.16);
    const lineDist = portrait ? 21.5 * clamp(0.56 / aspect, 1, 1.6) : 21 * fit;
    // Showroom shot. With boxes on the ground it pulls back to take them in.
    const reach = v.size.length + v.yardDepth * play;
    const showDist = (reach * 1.5 + v.size.height * 0.8 + 2.6) * (portrait ? clamp(0.7 / aspect, 1.15, 1.9) : clamp(1.5 / aspect, 1, 1.5));
    const showPitch = clamp(0.14 + 0.1 * play + orbit.pitch, 0.02, 1.0);

    // While the truck drives out, the camera goes with it.
    const drift = v.driving ? v.x - v.bay.x : 0;
    const tgt = new THREE.Vector3(0.2, 1.05, 0).lerp(new THREE.Vector3(v.bay.x + drift - v.yardDepth * 0.5 * play, v.size.height * (0.44 - 0.1 * play), v.bay.z), m);
    const yaw = lineYaw + (orbit.yaw - lineYaw) * m;
    const pitch = linePitch + (showPitch - linePitch) * m;
    // With the tracking phone on screen, the vehicle moves left and the camera steps back to make room for it.
    settle(anim, 'phone', state.phone ? 1 : 0, ease(dt, 4));
    // On a tall screen the phone sits top right, so there the vehicle moves left of the middle.
    const room = anim.phone;
    const dist = (lineDist + (showDist - lineDist) * m) * (1 + (portrait ? 0.08 : 0.12) * room * m);
    const sx = (portrait ? -0.16 * room : 0.2 - 0.09 * room) * m;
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

  function dragToTurn(el, o, { size, live, press, onGrab, onTap, onHover }) {
    let last = null;
    let start = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      // A press that takes hold of a box moves the box, not the view.
      if (press?.(e)) return;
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
    press: (e) => anim.mode > 0.5 && pickBox(e),
    onGrab: () => stage.dispatchEvent(new CustomEvent('stage-grab')),
    // With a box picked up, a tap says where it goes. Otherwise a tap on the vehicle opens or shuts the rear door.
    onTap: (e) => {
      if (anim.mode < 0.5 || !canHandle()) return;
      const r = rayAt(e.clientX, e.clientY);
      const onHull = r.intersectsBox(hullOf(fleet[state.selected]));
      if (held) placeHeld(r, onHull);
      // At the drop point a stray tap must not shut the boxes in: there it only opens the door.
      else if (onHull && !(delivery && state.bay && fleet[state.selected].gGoal.includes(1))) swingDoor(!state.bay);
    },
    onHover: (e) => {
      hover.x = e.clientX;
      hover.y = e.clientY;
      hover.moved = true;
    },
  });
  canvas.addEventListener('pointermove', moveBox);
  canvas.addEventListener('pointerup', dropBox);
  canvas.addEventListener('pointercancel', cancelBox);
  // On a phone, a touch that starts on a box (or while one is picked up) handles the box: the page must not scroll,
  // select text or open its long-press menu under the finger. Anywhere else the page scrolls as usual.
  canvas.addEventListener(
    'touchstart',
    (e) => {
      if (anim.mode < 0.5 || !canHandle() || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (held || cargoAt(t.clientX, t.clientY) >= 0) e.preventDefault();
    },
    { passive: false },
  );
  canvas.addEventListener('contextmenu', (e) => {
    if (anim.mode > 0.5) e.preventDefault();
  });
  canvas.addEventListener('keydown', (e) => {
    if (anim.mode < 0.5 || !canHandle()) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      const next = fleet[state.selected].gGoal.indexOf(0);
      if (next >= 0) {
        if (!state.bay) swingDoor(true);
        loadItems([next]);
      } else swingDoor(!state.bay);
    } else if (e.key === 'u' || e.key === 'U') {
      e.preventDefault();
      if (!state.bay) swingDoor(true);
      unloadLast();
    }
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

    // The helper stands a little back from the load space and off to the far side, clear of the opening, and
    // turns to face the viewer once he has walked in, wherever the card is turned.
    const h = card.helper;
    helper.group.visible = h > 0.01;
    const hx = v.rearX - 1.3 - (1 - outCubic(h)) * 1.8;
    const hz = -(v.size.width / 2 + 0.35);
    helper.group.position.set(hx, 0, hz);

    const reach = v.size.length + 2 * h;
    const dist = (reach * 1.42 + v.size.height * 0.8 + 2.1) * clamp(1.55 / rigCam.aspect, 1, 1.7);
    const pitch = clamp(0.2 + card.pitch, 0.03, 0.95);
    const tx = -0.95 * h;
    const ty = v.size.height * 0.42;
    rigCam.position.set(tx + dist * Math.cos(pitch) * Math.cos(card.yaw), ty + dist * Math.sin(pitch), dist * Math.cos(pitch) * Math.sin(card.yaw));
    rigCam.lookAt(tx, ty, 0);
    // He is built facing +x, the way he walks in; as he arrives he turns round to the camera.
    const face = Math.atan2(-(rigCam.position.z - hz), rigCam.position.x - hx);
    helper.group.rotation.y = face * outCubic(h);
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
      if (drag && anim.mode < 0.4) cancelBox();
      if (hover.moved) {
        hover.moved = false;
        hover.index = anim.mode > 0.5 ? cargoAt(hover.x, hover.y) : -1;
        canvas.classList.toggle('is-pointing', hover.index >= 0 && grabbable(fleet[state.selected], hover.index));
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
        updateDelivery(dt);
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
  report();
  requestAnimationFrame(frame);

  return {
    select(id) {
      if (!fleet[id] || id === state.selected) return;
      cancelBox();
      cancelDelivery();
      state.selected = id;
      orbit.goal = state.bay ? fleet[id].bayYaw : FRONT_YAW;
      orbit.pitch = 0;
      card.dirty = true;
    },
    setBay(open) {
      swingDoor(open);
    },
    /** A top-down picture of a vehicle, as a data URL, for the tracking map. */
    topView(id) {
      return renderTopView(id);
    },
    /** Makes room on the right of the view for the tracking phone. */
    setPhone(on) {
      state.phone = on;
    },
    /**
     * Loads a visitor's order into a vehicle: `plan` is the packing from order.js (its `placed` list), or null to give
     * the vehicle back its own load. The items wait on the ground, ready to be loaded.
     */
    setOrder(id, plan) {
      if (fleet[id]) setOrder(fleet[id], plan);
    },
    /** Puts every box still on the ground aboard, one after another, opening the door first if it is shut. */
    loadAll() {
      if (anim.mode < 0.5 || delivery) return;
      cancelBox();
      const v = fleet[state.selected];
      const rest = v.gGoal.flatMap((g, i) => (g === 0 ? [i] : []));
      if (rest.length === 0) return;
      if (!state.bay) swingDoor(true);
      loadItems(rest, 0.1);
    },
    /** Sends the loaded truck out to the drop point. Returns false if it cannot go yet. */
    deliver() {
      return startDelivery();
    },
    /** Pauses or resumes a run on the road. */
    togglePause() {
      if (!delivery || delivery.phase === 'arrived') return;
      delivery.paused = !delivery.paused;
      emitDelivery();
    },
    /** Normal speed is 1. Full speed plays the run faster. */
    setRunSpeed(scale) {
      runScale = scale;
    },
    /** After a drop, sends the truck back to the bay. */
    returnToYard() {
      if (!delivery || delivery.phase !== 'arrived') return;
      cancelBox();
      swingDoor(false);
      delivery.phase = 'returning';
      delivery.heading = -1;
      delivery.paused = false;
      emitDelivery();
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
