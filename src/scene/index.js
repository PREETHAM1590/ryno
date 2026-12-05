import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { builders } from './vehicles.js';
import { createEnvironment } from './environment.js';
import { ringTexture } from './kit.js';

const SPEED = 21; // convoy speed, m/s

// Convoy formation: lane (z) and position along the road (x).
const FORMATION = {
  truck: { x: -4, z: 0, phase: 0 },
  van: { x: 2, z: 3.6, phase: 1.7 },
  trike: { x: 7.5, z: -3.6, phase: 3.1 },
  scooter: { x: 12, z: -0.2, phase: 4.6 },
};

// Per-vehicle showcase shots: which side to view from and how far back to stand.
const FOCUS = {
  truck: { side: 1, dist: 13.5 },
  van: { side: 1, dist: 9.6 },
  trike: { side: 1, dist: 6.6 },
  scooter: { side: 1, dist: 4.6 },
};

// Camera keyframes per page section. shift moves the picture right/down as a fraction of the viewport.
const SHOTS = {
  hero: { pos: [23.5, 3.4, 5.2], tgt: [3.5, 1.4, -0.6], shift: [0.25, 0.03], mshift: [0, 0.27] },
  services: { pos: [-17, 3.2, -5.6], tgt: [2, 1.5, 0.4], shift: [-0.22, 0.02], mshift: [0, -0.2] },
  kpi: { pos: [2, 44, 9], tgt: [2, 0, 0], shift: [0, 0], mshift: [0, 0] },
  process: { pos: [-27, 11, 2.4], tgt: [9, 0.5, 0], shift: [0, -0.13], mshift: [0, -0.1] },
  quote: { pos: [25, 1.4, 1.8], tgt: [0, 1.8, -1.2], shift: [0.2, 0.05], mshift: [0, 0.22] },
};

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function initScene(canvas, { reducedMotion = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0a1322, 60, 250);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.36;

  const camera = new THREE.PerspectiveCamera(35, 1, 0.3, 1500);

  scene.add(new THREE.HemisphereLight(0x9cbcff, 0x0b0e15, 0.55));
  const key = new THREE.DirectionalLight(0xd4e2ff, 1.9);
  key.position.set(-5, 20, 12);
  key.target.position.set(2, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -16, right: 16, top: 11, bottom: -11, near: 1, far: 60 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xff9558, 1.1); // warm kick from the dusk horizon
  rim.position.set(-12, 3.5, -9);
  scene.add(rim);

  const env = createEnvironment(scene, renderer.capabilities.getMaxAnisotropy());

  const fleet = {};
  for (const [id, build] of Object.entries(builders)) {
    const v = build();
    const f = FORMATION[id];
    v.group.position.set(f.x, 0, f.z);
    v.base = f;
    v.spread = 0;
    scene.add(v.group);
    fleet[id] = v;
  }

  // Selection ring that sits under the vehicle picked in the fleet section
  const ring = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: ringTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0,
    }),
  );
  ring.position.y = 0.04;
  scene.add(ring);

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.6, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let selected = 'truck';
  let anchors = [];
  let width = 1;
  let height = 1;
  const pointer = new THREE.Vector2();
  const pointerEased = new THREE.Vector2();

  function measure() {
    anchors = [...document.querySelectorAll('[data-cam]')].map((el) => {
      const rect = el.getBoundingClientRect();
      return { key: el.dataset.cam, mid: rect.top + window.scrollY + rect.height / 2 };
    });
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    camera.aspect = width / height;
    measure();
  }

  const tmp = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };

  /** Resolve a section key into a camera shot for the current viewport. */
  function shot(key, out) {
    const aspect = width / height;
    const portrait = aspect < 1;
    let shift;
    if (key === 'fleet') {
      const v = fleet[selected];
      const f = FOCUS[selected];
      out.tgt.set(v.group.position.x, v.size.height * 0.48, v.group.position.z);
      out.pos.set(0.62, 0.26, f.side).normalize().multiplyScalar(f.dist).add(out.tgt);
      shift = portrait ? [0, -0.2] : [0.2, 0.02];
    } else {
      const s = SHOTS[key] ?? SHOTS.hero;
      out.pos.fromArray(s.pos);
      out.tgt.fromArray(s.tgt);
      shift = portrait ? s.mshift : s.shift;
    }
    // Narrow viewports see less of the road, so pull the camera back.
    const pull = THREE.MathUtils.clamp(1.55 / aspect, 1, 1.6);
    out.pos.sub(out.tgt).multiplyScalar(pull).add(out.tgt);
    out.shift = shift;
    return out;
  }

  const a = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), shift: [0, 0] };
  const b = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), shift: [0, 0] };
  const cur = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), sx: 0, sy: 0, ready: false };
  let fleetWeight = 0;

  function updateCamera(dt) {
    if (!anchors.length) return;
    const y = window.scrollY + height / 2;
    let i = 0;
    while (i < anchors.length - 2 && y > anchors[i + 1].mid) i++;
    const from = anchors[i];
    const to = anchors[Math.min(i + 1, anchors.length - 1)];
    const t = to === from ? 0 : smooth(0.22, 0.78, (y - from.mid) / (to.mid - from.mid));
    shot(from.key, a);
    shot(to.key, b);
    tmp.pos.lerpVectors(a.pos, b.pos, t);
    tmp.tgt.lerpVectors(a.tgt, b.tgt, t);
    const sx = a.shift[0] + (b.shift[0] - a.shift[0]) * t;
    const sy = a.shift[1] + (b.shift[1] - a.shift[1]) * t;
    fleetWeight = (from.key === 'fleet' ? 1 - t : 0) + (to.key === 'fleet' ? t : 0);

    const k = cur.ready ? 1 - Math.exp(-dt * 3.2) : 1;
    cur.pos.lerp(tmp.pos, k);
    cur.tgt.lerp(tmp.tgt, k);
    cur.sx += (sx - cur.sx) * k;
    cur.sy += (sy - cur.sy) * k;
    cur.ready = true;

    pointerEased.lerp(pointer, 1 - Math.exp(-dt * 2.5));
    camera.fov = camera.aspect < 1 ? 50 : 35;
    camera.position.copy(cur.pos);
    camera.lookAt(cur.tgt);
    if (!reducedMotion) {
      const reach = cur.pos.distanceTo(cur.tgt) * 0.035;
      camera.translateX(pointerEased.x * reach);
      camera.translateY(-pointerEased.y * reach * 0.6);
      camera.lookAt(cur.tgt);
    }
    camera.setViewOffset(width, height, -cur.sx * width, -cur.sy * height, width, height);
  }

  function updateFleet(time, dt) {
    for (const [id, v] of Object.entries(fleet)) {
      const p = v.base.phase;
      const small = id === 'scooter' || id === 'trike';
      // In the fleet section the other vehicles pull ahead or drop back to clear the shot.
      const away = id === selected ? 0 : Math.sign(v.base.x - fleet[selected].base.x || 1) * 20 * fleetWeight;
      v.spread += (away - v.spread) * (1 - Math.exp(-dt * 2.2));
      v.group.position.x = v.base.x + v.spread + Math.sin(time * 0.31 + p) * 0.35;
      v.group.position.z = v.base.z + Math.sin(time * 0.23 + p * 2) * (small ? 0.22 : 0.08);
      v.group.position.y = Math.sin(time * 5.1 + p) * 0.006 + Math.sin(time * 1.3 + p) * 0.008;
      v.group.rotation.z = Math.sin(time * 1.1 + p) * 0.004;
      v.group.rotation.x = Math.sin(time * 0.9 + p) * (id === 'scooter' ? 0.03 : 0.005);
      for (const w of v.wheels) w.rotation.z -= (SPEED * dt) / w.userData.radius;
    }
    const v = fleet[selected];
    ring.position.x = v.group.position.x;
    ring.position.z = v.group.position.z;
    ring.scale.set(v.size.length * 1.35, 1, Math.max(2.6, v.size.length * 0.52));
    ring.material.opacity = fleetWeight * (0.5 + Math.sin(time * 2.4) * 0.12);
  }

  let last = performance.now();
  let time = 0;
  let distance = 0;
  let started = false;

  function frame() {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    time += dt;
    distance += SPEED * dt * (reducedMotion ? 0.35 : 1);
    env.update(distance);
    updateFleet(time, dt);
    updateCamera(dt);
    composer.render();
    if (!started) {
      started = true;
      canvas.dispatchEvent(new CustomEvent('scene-ready', { bubbles: true }));
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('load', measure);
  new ResizeObserver(measure).observe(document.body);
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer.set((e.clientX / width) * 2 - 1, (e.clientY / height) * 2 - 1);
  });

  resize();
  requestAnimationFrame(frame);

  return {
    selectVehicle(id) {
      if (fleet[id]) selected = id;
    },
  };
}
