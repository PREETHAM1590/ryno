import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const DAY = { hemi: new THREE.Color(0xffffff), ground: new THREE.Color(0xcfc8ba), key: new THREE.Color(0xfff6ea) };
const NIGHT = { hemi: new THREE.Color(0x8fa6e8), ground: new THREE.Color(0x23252b), key: new THREE.Color(0xb4c8ff) };
const mix = (a, b, t) => a + (b - a) * t;

/** Renderer, studio lighting and a shadow-only floor, so vehicles sit directly on the page. */
export function createStudio(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  // Every frame is drawn in full, so density is capped: a 1.5 image is sharp on phones and costs far less than 2.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.62;

  const hemi = new THREE.HemisphereLight(0xffffff, 0xcfc8ba, 0.55);
  scene.add(hemi);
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

  // Night only: a warm street lamp from behind, so shapes keep an edge against a dark page.
  const lamp = new THREE.DirectionalLight(0xffb066, 0);
  lamp.position.set(-9, 7, -8);
  scene.add(lamp, lamp.target);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ opacity: 0.16 }),
  );
  floor.receiveShadow = true;
  scene.add(floor);

  /** 0 is the daylight studio, 1 is moonlight with a street lamp. */
  function setNight(t) {
    hemi.color.lerpColors(DAY.hemi, NIGHT.hemi, t);
    hemi.groundColor.lerpColors(DAY.ground, NIGHT.ground, t);
    hemi.intensity = mix(0.55, 0.42, t);
    key.color.lerpColors(DAY.key, NIGHT.key, t);
    key.intensity = mix(1.75, 0.85, t);
    lamp.intensity = 1.1 * t;
    scene.environmentIntensity = mix(0.62, 0.3, t);
    floor.material.opacity = mix(0.16, 0.45, t);
  }

  return { renderer, scene, setNight };
}
