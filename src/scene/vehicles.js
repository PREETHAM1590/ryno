import * as THREE from 'three';
import {
  M, box, cyl, limb, mesh, extrude, sidePanels, slantPanel, wheel, decal,
  liveryTexture, markTexture, glowTexture,
} from './kit.js';

// Every vehicle is built facing +X with its origin on the road under its centre.
// Units are metres.

let flareTex;
let beamTex;

function lights(g, { front, y, z, beam = 14, spread = 6 }) {
  flareTex ??= glowTexture({ inner: 'rgba(255,240,210,1)' });
  beamTex ??= glowTexture({ inner: 'rgba(255,236,200,1)', cx: 0.24 });
  for (const side of z) {
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flareTex, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.32, transparent: true,
    }));
    flare.position.set(front + 0.06, y, side);
    flare.scale.setScalar(0.9);
    g.add(flare);
  }
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(beam, spread),
    new THREE.MeshBasicMaterial({
      map: beamTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.42,
    }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(front + beam / 2 - beam * 0.16, 0.035, 0);
  g.add(pool);
}

function addWheels(g, list, positions, r, w, style) {
  for (const [x, z] of positions) {
    const wh = wheel(r, w, style);
    wh.position.set(x, r, z);
    g.add(wh);
    list.push(wh);
  }
}

export function buildTruck() {
  const g = new THREE.Group();
  const wheels = [];

  // Ladder chassis and running gear
  g.add(box(6.7, 0.2, 0.9, M.plastic, -0.25, 0.74, 0));
  for (const s of [-1, 1]) {
    g.add(box(1.5, 0.5, 0.5, M.graphite, 0.25, 0.6, s * 0.86, 0.07)); // battery packs
    g.add(box(1.5, 0.04, 0.02, M.drl, 0.25, 0.72, s * 1.115));
    g.add(box(2.7, 0.05, 0.04, M.steel, 0.2, 0.44, s * 1.17));
    g.add(box(0.03, 0.5, 0.52, M.plastic, -2.62, 0.5, s * 0.92)); // mud flaps
    g.add(box(1.5, 0.05, 0.62, M.plastic, -1.9, 1.02, s * 0.92)); // rear wings
  }

  // Cab-over cabin
  const s = new THREE.Shape();
  s.moveTo(1.8, 0.5);
  s.lineTo(1.98, 0.5);
  s.absarc(2.6, 0.5, 0.62, Math.PI, 0, true);
  s.lineTo(3.5, 0.5);
  s.lineTo(3.56, 1.3);
  s.lineTo(3.5, 1.52);
  s.lineTo(3.12, 2.52);
  s.quadraticCurveTo(3.05, 2.68, 2.86, 2.68);
  s.lineTo(1.8, 2.68);
  s.lineTo(1.8, 0.5);
  g.add(extrude(s, 2.34, 0.07, M.accent));

  g.add(slantPanel([3.5, 1.52], [3.12, 2.52], 2.06, M.glass, 0.05));
  g.add(sidePanels([[2.02, 1.56], [3.36, 1.56], [3.03, 2.42], [2.02, 2.42]], 1.17, M.glass, 0.07));
  g.add(box(0.06, 0.09, 2.1, M.plastic, 3.5, 1.47, 0, 0.02)); // scuttle
  for (const z of [-0.5, 0.4]) { // wipers
    const w = box(0.46, 0.02, 0.025, M.plastic, 3.44, 1.76, z);
    w.rotation.z = Math.atan2(1, -0.38);
    g.add(w);
  }

  g.add(box(0.34, 0.36, 2.4, M.plastic, 3.45, 0.62, 0, 0.09)); // bumper
  g.add(box(0.06, 0.46, 1.24, M.plastic, 3.545, 1.1, 0, 0.02)); // grille
  for (const y of [0.97, 1.1, 1.23]) g.add(box(0.02, 0.028, 1.12, M.chrome, 3.578, y, 0));
  g.add(box(0.03, 0.14, 0.14, M.accent, 3.585, 1.1, 0, 0.02));
  for (const side of [-1, 1]) {
    g.add(box(0.09, 0.2, 0.44, M.head, 3.535, 0.98, side * 0.9, 0.035));
    g.add(box(0.05, 0.03, 0.44, M.drl, 3.55, 1.13, side * 0.9));
    g.add(box(0.05, 0.08, 0.14, M.amber, 3.6, 0.62, side * 0.95, 0.02));
    g.add(box(0.05, 0.05, 0.28, M.plastic, 3.3, 2.06, side * 1.28));
    g.add(box(0.1, 0.44, 0.2, M.plastic, 3.36, 1.92, side * 1.44, 0.04)); // mirror
    g.add(box(0.012, 0.36, 0.14, M.chrome, 3.305, 1.92, side * 1.44));
    g.add(box(0.14, 0.035, 0.02, M.chrome, 2.2, 1.42, side * 1.175)); // door handle
    g.add(box(0.014, 0.4, 0.012, M.plastic, 2.0, 1.36, side * 1.172)); // door seams
    g.add(box(0.014, 0.4, 0.012, M.plastic, 3.36, 1.36, side * 1.172));
    g.add(box(0.5, 0.05, 0.22, M.plastic, 2.6, 0.5, side * 1.1)); // cab step
  }
  for (const z of [-0.8, -0.4, 0, 0.4, 0.8]) g.add(box(0.08, 0.035, 0.1, M.amber, 2.98, 2.695, z, 0.015));

  // Roof air deflector bridging cab and body
  const d = new THREE.Shape();
  d.moveTo(1.84, 2.66);
  d.lineTo(2.86, 2.66);
  d.quadraticCurveTo(2.5, 3.3, 1.84, 3.38);
  d.lineTo(1.84, 2.66);
  g.add(extrude(d, 2.1, 0.06, M.accent));

  // Cargo body
  g.add(box(5.2, 2.4, 2.44, M.white, -1.0, 2.2, 0, 0.05));
  g.add(box(5.22, 0.1, 2.46, M.steel, -1.0, 1.03, 0));
  g.add(box(5.22, 0.05, 2.46, M.steel, -1.0, 3.39, 0));
  const livery = liveryTexture(4.6 / 1.9);
  g.add(decal(4.6, 1.9, livery, -1.0, 2.2, 1.223));
  g.add(decal(4.6, 1.9, livery, -1.0, 2.2, -1.223, true));

  // Rear doors and lighting
  g.add(box(0.014, 2.24, 0.014, M.plastic, -3.605, 2.2, 0));
  for (const z of [-0.85, -0.3, 0.3, 0.85]) {
    g.add(cyl(0.018, 2.24, M.steel, -3.62, 2.2, z, 'y', 8));
    g.add(box(0.04, 0.06, 0.12, M.steel, -3.63, 1.75, z));
  }
  g.add(box(0.12, 0.12, 2.34, M.plastic, -3.54, 0.78, 0, 0.03));
  for (const side of [-1, 1]) {
    g.add(box(0.05, 0.13, 0.3, M.tail, -3.6, 0.93, side * 0.96, 0.02));
    g.add(box(0.05, 0.13, 0.12, M.amber, -3.6, 0.93, side * 0.72, 0.02));
    g.add(box(0.04, 0.05, 0.14, M.tail, -3.61, 3.33, side * 1.02));
  }
  g.add(box(0.02, 0.14, 0.5, M.plate, -3.61, 0.78, 0));

  addWheels(g, wheels, [[2.6, 1.02], [2.6, -1.02]], 0.48, 0.3, 'steel');
  addWheels(g, wheels, [[-1.9, 1.06], [-1.9, 0.76], [-1.9, -1.06], [-1.9, -0.76]], 0.48, 0.27, 'steel');

  lights(g, { front: 3.56, y: 0.98, z: [-0.9, 0.9], beam: 18, spread: 7 });
  return { group: g, wheels, size: { length: 7.2, height: 3.4 } };
}

export function buildVan() {
  const g = new THREE.Group();
  const wheels = [];

  const s = new THREE.Shape();
  s.moveTo(-2.7, 0.42);
  s.lineTo(-2.03, 0.42);
  s.absarc(-1.55, 0.4, 0.48, Math.PI, 0, true);
  s.lineTo(1.22, 0.4);
  s.absarc(1.7, 0.4, 0.48, Math.PI, 0, true);
  s.lineTo(2.62, 0.42);
  s.quadraticCurveTo(2.74, 0.44, 2.74, 0.6);
  s.lineTo(2.72, 0.95);
  s.quadraticCurveTo(2.7, 1.1, 2.5, 1.17);
  s.lineTo(2.18, 1.3);
  s.lineTo(1.42, 2.2);
  s.quadraticCurveTo(1.25, 2.43, 0.9, 2.45);
  s.lineTo(-2.5, 2.45);
  s.quadraticCurveTo(-2.7, 2.45, -2.7, 2.25);
  s.lineTo(-2.7, 0.42);
  g.add(extrude(s, 2.0, 0.09, M.white));

  g.add(slantPanel([2.18, 1.3], [1.42, 2.2], 1.7, M.glass, 0.05));
  g.add(sidePanels([[0.72, 1.42], [1.98, 1.42], [1.4, 2.12], [0.72, 2.12]], 1.0, M.glass, 0.07));

  // Cladding, bumpers and trim
  g.add(box(2.26, 0.14, 2.02, M.plastic, 0.075, 0.47, 0));
  g.add(box(0.22, 0.3, 1.98, M.plastic, 2.65, 0.56, 0, 0.08));
  g.add(box(0.18, 0.28, 1.98, M.plastic, -2.66, 0.56, 0, 0.07));
  g.add(box(0.04, 0.14, 0.9, M.plastic, 2.735, 0.8, 0, 0.02));
  g.add(box(0.03, 0.026, 1.3, M.drl, 2.728, 0.94, 0));
  g.add(box(0.03, 0.1, 0.1, M.accent, 2.74, 1.02, 0, 0.02));
  const livery = liveryTexture(2.7 / 0.95, { tagline: false });
  const mark = markTexture();
  for (const side of [-1, 1]) {
    g.add(box(0.12, 0.15, 0.42, M.head, 2.66, 1.02, side * 0.7, 0.05));
    g.add(box(0.06, 0.06, 0.16, M.amber, 2.74, 0.6, side * 0.78, 0.02));
    g.add(box(0.05, 0.05, 0.16, M.plastic, 1.93, 1.5, side * 1.06));
    g.add(box(0.09, 0.2, 0.16, M.plastic, 1.96, 1.52, side * 1.16, 0.04)); // mirror
    g.add(box(4.6, 0.09, 0.012, M.accent, -0.3, 1.14, side * 1.001));
    g.add(box(0.012, 1.7, 0.012, M.plastic, 0.62, 1.45, side * 1.001)); // door seams
    g.add(box(0.012, 1.7, 0.012, M.plastic, -0.72, 1.45, side * 1.001));
    g.add(box(0.012, 0.85, 0.012, M.plastic, 2.02, 0.95, side * 1.001));
    g.add(box(0.13, 0.03, 0.02, M.chrome, 0.8, 1.3, side * 1.008));
    g.add(box(0.13, 0.03, 0.02, M.chrome, 0.46, 1.3, side * 1.008));
    g.add(decal(2.7, 0.95, livery, -1.5, 1.72, side * 1.004, side < 0));
    g.add(box(0.04, 0.52, 0.1, M.tail, -2.705, 1.78, side * 0.88, 0.02));
    g.add(box(0.04, 0.12, 0.1, M.amber, -2.705, 1.42, side * 0.88, 0.02));
  }
  g.add(box(0.012, 1.8, 0.012, M.plastic, -2.705, 1.4, 0));
  g.add(box(0.02, 0.5, 1.5, M.glass, -2.7, 1.92, 0, 0.01));
  g.add(box(0.02, 0.13, 0.46, M.plate, -2.705, 0.95, 0));
  const rearMark = decal(0.3, 0.3, mark, -2.712, 1.35, 0.45);
  rearMark.rotation.y = -Math.PI / 2;
  g.add(rearMark);
  for (const x of [-1.9, -0.9, 0.1]) g.add(box(0.05, 0.02, 1.7, M.white, x, 2.455, 0, 0.01)); // roof ribs

  addWheels(g, wheels, [[1.7, 0.88], [1.7, -0.88], [-1.55, 0.88], [-1.55, -0.88]], 0.36, 0.24, 'alloy');
  lights(g, { front: 2.74, y: 1.02, z: [-0.7, 0.7], beam: 15, spread: 6 });
  return { group: g, wheels, size: { length: 5.4, height: 2.5 } };
}

export function buildTrike() {
  const g = new THREE.Group();
  const wheels = [];

  const s = new THREE.Shape();
  s.moveTo(0.05, 0.36);
  s.lineTo(0.78, 0.36);
  s.lineTo(0.84, 0.6);
  s.lineTo(1.42, 0.64);
  s.quadraticCurveTo(1.52, 0.68, 1.52, 0.84);
  s.lineTo(1.5, 1.0);
  s.lineTo(1.43, 1.08);
  s.lineTo(1.08, 1.82);
  s.quadraticCurveTo(1.03, 1.9, 0.9, 1.9);
  s.lineTo(0.05, 1.9);
  s.lineTo(0.05, 0.36);
  g.add(extrude(s, 1.34, 0.07, M.accent));

  g.add(slantPanel([1.43, 1.08], [1.08, 1.82], 1.12, M.glass, 0.06));
  g.add(sidePanels([[0.2, 1.12], [1.3, 1.12], [1.02, 1.74], [0.2, 1.74]], 0.67, M.glass, 0.06));
  const wiper = box(0.4, 0.018, 0.022, M.plastic, 1.31, 1.4, 0.1);
  wiper.rotation.z = Math.atan2(0.74, -0.35);
  g.add(wiper);

  g.add(box(0.1, 0.1, 1.2, M.plastic, 1.5, 0.7, 0, 0.03));
  g.add(cyl(0.1, 0.05, M.chrome, 1.52, 0.9, 0, 'x'));
  g.add(cyl(0.082, 0.06, M.head, 1.53, 0.9, 0, 'x'));
  g.add(box(0.02, 0.02, 0.9, M.drl, 1.512, 1.035, 0));
  for (const side of [-1, 1]) {
    g.add(cyl(0.05, 0.05, M.amber, 1.515, 0.86, side * 0.46, 'x', 14));
    g.add(limb([1.34, 1.3, side * 0.66], [1.4, 1.42, side * 0.8], 0.012, M.plastic));
    g.add(box(0.05, 0.16, 0.1, M.plastic, 1.4, 1.46, side * 0.82, 0.02));
    g.add(box(0.1, 0.03, 0.02, M.chrome, 0.32, 1.0, side * 0.675));
    g.add(box(0.012, 0.66, 0.012, M.plastic, 0.2, 0.78, side * 0.672));
    g.add(box(0.012, 0.42, 0.012, M.plastic, 1.3, 0.9, side * 0.672));
    g.add(limb([1.2, 0.24, side * 0.1], [1.12, 0.66, side * 0.1], 0.022, M.steel)); // fork
  }
  const fender = mesh(new THREE.TorusGeometry(0.27, 0.05, 8, 20, Math.PI), M.plastic, 1.2, 0.24, 0);
  fender.scale.z = 2.2;
  g.add(fender);

  // Cargo box
  g.add(box(1.9, 0.12, 0.9, M.plastic, -0.75, 0.42, 0));
  g.add(box(1.72, 1.3, 1.42, M.white, -0.86, 1.15, 0, 0.04));
  g.add(box(1.74, 0.06, 1.44, M.steel, -0.86, 0.52, 0));
  const livery = liveryTexture(1.5 / 0.9, { tagline: false });
  g.add(decal(1.5, 0.9, livery, -0.86, 1.15, 0.713));
  g.add(decal(1.5, 0.9, livery, -0.86, 1.15, -0.713, true));
  g.add(box(0.012, 1.16, 0.012, M.plastic, -1.722, 1.15, 0));
  g.add(cyl(0.014, 1.1, M.steel, -1.73, 1.15, 0.12, 'y', 8));
  g.add(box(0.06, 0.08, 1.3, M.plastic, -1.7, 0.42, 0));
  g.add(box(0.02, 0.1, 0.34, M.plate, -1.735, 0.42, 0));
  for (const side of [-1, 1]) {
    g.add(box(0.04, 0.09, 0.2, M.tail, -1.735, 0.6, side * 0.56, 0.015));
    g.add(box(0.5, 0.03, 0.18, M.plastic, -0.95, 0.5, side * 0.64)); // mudguards
  }

  addWheels(g, wheels, [[1.2, 0]], 0.24, 0.13, 'alloy');
  addWheels(g, wheels, [[-0.95, 0.62], [-0.95, -0.62]], 0.24, 0.14, 'alloy');
  lights(g, { front: 1.54, y: 0.9, z: [0], beam: 11, spread: 4.5 });
  return { group: g, wheels, size: { length: 3.3, height: 1.9 } };
}

export function buildScooter() {
  const g = new THREE.Group();
  const wheels = [];

  // Frame and bodywork
  g.add(box(0.56, 0.07, 0.34, M.graphite, 0.06, 0.3, 0, 0.03)); // floorboard
  const apron = box(0.07, 0.66, 0.4, M.white, 0.41, 0.63, 0, 0.03);
  apron.rotation.z = 0.33;
  g.add(apron);
  g.add(limb([0.63, 0.23, 0.085], [0.38, 0.98, 0.085], 0.022, M.steel));
  g.add(limb([0.63, 0.23, -0.085], [0.38, 0.98, -0.085], 0.022, M.steel));
  const fender = mesh(new THREE.TorusGeometry(0.255, 0.045, 8, 20, Math.PI), M.white, 0.63, 0.23, 0);
  fender.scale.z = 1.7;
  g.add(fender);

  g.add(box(0.2, 0.15, 0.3, M.white, 0.38, 1.0, 0, 0.06)); // headlamp cowl
  g.add(cyl(0.065, 0.05, M.head, 0.475, 0.99, 0, 'x'));
  g.add(cyl(0.017, 0.64, M.plastic, 0.35, 1.07, 0, 'z', 10));
  g.add(box(0.1, 0.012, 0.14, M.glass, 0.33, 1.085, 0));
  for (const side of [-1, 1]) {
    g.add(cyl(0.024, 0.12, M.rubber, 0.35, 1.07, side * 0.28, 'z', 10));
    g.add(limb([0.35, 1.07, side * 0.2], [0.33, 1.28, side * 0.3], 0.008, M.plastic));
    g.add(cyl(0.05, 0.015, M.plastic, 0.33, 1.3, side * 0.3, 'x', 14));
    g.add(box(0.03, 0.03, 0.04, M.amber, 0.47, 0.88, side * 0.14, 0.01));
  }

  const b = new THREE.Shape();
  b.moveTo(-0.14, 0.27);
  b.lineTo(-0.1, 0.66);
  b.quadraticCurveTo(-0.1, 0.78, -0.2, 0.78);
  b.lineTo(-0.94, 0.72);
  b.quadraticCurveTo(-1.05, 0.63, -0.97, 0.52);
  b.lineTo(-0.5, 0.33);
  b.lineTo(-0.14, 0.27);
  g.add(extrude(b, 0.36, 0.07, M.white));
  g.add(box(0.62, 0.035, 0.012, M.accent, -0.55, 0.6, 0.181));
  g.add(box(0.62, 0.035, 0.012, M.accent, -0.55, 0.6, -0.181));
  g.add(box(0.64, 0.09, 0.3, M.seat, -0.46, 0.82, 0, 0.04));
  g.add(box(0.04, 0.06, 0.16, M.tail, -1.0, 0.63, 0, 0.02));
  g.add(box(0.015, 0.1, 0.17, M.plate, -1.0, 0.5, 0));

  // Carrier and insulated delivery box
  g.add(box(0.5, 0.03, 0.3, M.steel, -0.86, 0.87, 0));
  g.add(box(0.48, 0.48, 0.48, M.accent, -0.86, 1.13, 0, 0.05));
  g.add(box(0.5, 0.03, 0.5, M.graphite, -0.86, 1.3, 0, 0.012));
  const mark = markTexture();
  g.add(decal(0.26, 0.26, mark, -0.86, 1.1, 0.243));
  g.add(decal(0.26, 0.26, mark, -0.86, 1.1, -0.243, true));
  const back = decal(0.26, 0.26, mark, -1.103, 1.1, 0);
  back.rotation.y = -Math.PI / 2;
  g.add(back);

  // Rider
  const jacket = M.fabric;
  g.add(limb([-0.4, 0.95, 0], [-0.27, 1.4, 0], 0.15, jacket)); // torso
  const band = mesh(new THREE.TorusGeometry(0.152, 0.02, 8, 24), M.accent, -0.33, 1.2, 0);
  band.rotation.set(Math.PI / 2, 0.28, 0);
  g.add(band);
  g.add(mesh(new THREE.SphereGeometry(0.135, 24, 18), M.white, -0.2, 1.7, 0)); // helmet
  // Visor: a patch of sphere sitting just proud of the helmet shell, facing forward.
  const visor = mesh(
    new THREE.SphereGeometry(0.141, 28, 12, Math.PI - 1.3, 2.6, 0.98, 0.84),
    M.glass, -0.2, 1.7, 0,
  );
  g.add(visor);
  g.add(mesh(new THREE.TorusGeometry(0.136, 0.011, 8, 32), M.accent, -0.2, 1.7, 0)); // helmet stripe
  for (const side of [-1, 1]) {
    g.add(limb([-0.25, 1.42, side * 0.2], [0.02, 1.2, side * 0.25], 0.05, jacket));
    g.add(limb([0.02, 1.2, side * 0.25], [0.32, 1.08, side * 0.27], 0.042, jacket));
    g.add(mesh(new THREE.SphereGeometry(0.05, 12, 10), M.plastic, 0.34, 1.08, side * 0.27));
    g.add(limb([-0.38, 0.92, side * 0.1], [0.03, 0.86, side * 0.15], 0.075, M.plastic));
    g.add(limb([0.03, 0.86, side * 0.15], [0.12, 0.42, side * 0.12], 0.058, M.plastic));
    g.add(box(0.24, 0.08, 0.1, M.rubber, 0.18, 0.375, side * 0.12, 0.03));
  }

  addWheels(g, wheels, [[0.63, 0], [-0.6, 0]], 0.23, 0.11, 'alloy');
  lights(g, { front: 0.5, y: 0.99, z: [0], beam: 9, spread: 3.2 });
  return { group: g, wheels, size: { length: 1.9, height: 1.85 } };
}

export const builders = { scooter: buildScooter, trike: buildTrike, van: buildVan, truck: buildTruck };
