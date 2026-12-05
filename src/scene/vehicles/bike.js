import * as THREE from 'three';
import {
  M, box, cyl, tube, sphere, mesh, numberPlate, wordmark, flare, carton, place, bake, contactShadow,
} from '../kit.js';
import {
  L, loft, rod, spring, spin, surf, guard, spokedWheel, surfaceAt,
} from './parts-light.js';

// Hero Splendor / Honda Shine class 100-125 cc commuter on its centre stand, with a brand
// delivery box on the rear carrier. +x is forward, +z is the rider's right.
export function buildBike() {
  const g = new THREE.Group();
  const wheels = [];
  const flares = [];
  const cargo = [];
  const FA = 0.63;
  const RA = -0.62;
  const R = 0.3;
  const SIDES = [-1, 1];
  const add = (...o) => o.forEach((m) => g.add(m));

  // Steering axis: 25 degree rake through the front axle.
  const UX = -0.426;
  const UY = 0.904;
  const fork = (t, z = 0) => [FA + UX * t, R + UY * t, z];
  const along = (a, b, profile, mat, seg = 16) => {
    const va = new THREE.Vector3(...a);
    const d = new THREE.Vector3(...b).sub(va);
    const m = spin(profile.map(([r, h]) => [r, h * d.length()]), mat, 0, 0, 0, 'y', seg);
    m.position.copy(va);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return m;
  };

  /* Wheels */
  g.add(spokedWheel(wheels, FA, 0.0001, { r: R, w: 0.08, disc: true }));
  g.add(spokedWheel(wheels, RA, 0.0002, { r: R, w: 0.09, sprocket: true }));

  /* Frame: single down tube cradle, backbone, seat rails, swingarm */
  add(
    tube([[0.345, 0.9, 0], [0.33, 0.62, 0], [0.29, 0.42, 0], [0.18, 0.285, 0], [-0.14, 0.27, 0]], 0.02, M.black, { radial: 10 }),
    tube([[0.335, 0.93, 0], [0.1, 0.84, 0], [-0.14, 0.78, 0]], 0.022, M.black, { radial: 10 }),
    rod(fork(0.6), fork(0.8), 0.026, M.black, 10),
    cyl(0.03, 0.2, M.black, -0.14, 0.34, 0, 'z', 14),
  );
  for (const s of SIDES) {
    add(
      tube([[-0.14, 0.78, s * 0.1], [-0.45, 0.8, s * 0.105], [-0.9, 0.8, s * 0.1]], 0.012, M.black),
      tube([[-0.14, 0.36, s * 0.1], [-0.4, 0.5, s * 0.1], [-0.55, 0.77, s * 0.1]], 0.01, M.black),
      tube([[-0.14, 0.34, s * 0.115], [-0.4, 0.33, s * 0.117], [RA, R, s * 0.117]], 0.018, M.black, { radial: 10 }),
      cyl(0.016, 0.03, M.chrome, RA, R, s * 0.125, 'z', 12),
    );
    add(rod([-0.14, 0.3, s * 0.13], [-0.2, 0.2, s * 0.14], 0.01, M.black));
  }
  add(rod([-0.4, 0.34, -0.117], [-0.4, 0.34, 0.117], 0.012, M.black));

  /* Engine: finned single-cylinder with crankcase covers */
  add(loft([
    { x: -0.19, y: 0.36, w: 0.095, top: 0.09, bot: 0.1, n: 3 },
    { x: -0.06, y: 0.35, w: 0.105, top: 0.1, bot: 0.1, n: 3 },
    { x: 0.1, y: 0.36, w: 0.1, top: 0.1, bot: 0.095, n: 3 },
    { x: 0.17, y: 0.36, w: 0.085, top: 0.085, bot: 0.08, n: 3 },
  ], M.engine, { steps: 5 }));
  add(
    spin([[0, 0], [0.088, 0], [0.094, 0.008], [0.094, 0.03], [0.08, 0.036], [0, 0.036]], M.engine, 0.0, 0.345, 0.095, 'z', 32), // clutch cover
    spin([[0.04, 0.036], [0.06, 0.044], [0.06, 0.05], [0.04, 0.05]], L.castDark, 0.0, 0.345, 0.095, 'z', 24),
    spin([[0, 0], [0.074, 0], [0.078, 0.006], [0.078, 0.026], [0, 0.03]], L.castDark, 0.02, 0.35, -0.095, 'z', 32, [0, Math.PI * 2]),
    spin([[0, 0], [0.06, 0], [0.064, 0.02], [0, 0.026]], M.engine, -0.1, 0.3, -0.1, 'z', 24), // gearbox cover
    spin([[0, 0], [0.05, 0], [0.054, 0.012], [0, 0.016]], M.engine, -0.1, 0.3, 0.1, 'z', 24),
  );
  // Clutch cover ribs and bolts read as machined detail.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(cyl(0.006, 0.01, M.steel, Math.cos(a) * 0.075, 0.345 + Math.sin(a) * 0.075, 0.132, 'z', 6));
  }
  const barrel = new THREE.Group();
  barrel.position.set(0.04, 0.42, 0);
  barrel.rotation.z = -(Math.PI / 2 - 0.5);
  barrel.add(cyl(0.056, 0.22, L.castDark, 0, 0.11, 0, 'y', 20));
  for (let i = 0; i < 9; i++) barrel.add(cyl(0.077, 0.006, M.engine, 0, 0.02 + i * 0.0195, 0, 'y', 28));
  barrel.add(box(0.15, 0.12, 0.14, M.engine, 0, 0.26, 0, 0.02));
  for (let i = -3; i <= 3; i++) barrel.add(box(0.008, 0.125, 0.17, M.engine, i * 0.024, 0.26, 0, 0.003));
  barrel.add(cyl(0.04, 0.035, L.castDark, 0, 0.335, 0, 'y', 16));
  barrel.add(cyl(0.012, 0.05, M.black, 0, 0.3, 0.095, 'z', 8));
  add(barrel);
  add(
    loft([
      { x: -0.3, y: 0.58, w: 0.06, top: 0.05, bot: 0.04, n: 2.8 },
      { x: -0.15, y: 0.575, w: 0.07, top: 0.055, bot: 0.045, n: 2.8 },
      { x: -0.05, y: 0.57, w: 0.055, top: 0.045, bot: 0.04, n: 2.8 },
    ], M.black, { steps: 4 }), // air filter box
    rod([-0.05, 0.57, 0], [0.08, 0.56, 0], 0.028, M.black, 12),
    tube([[0.06, 0.6, -0.02], [0.1, 0.7, -0.05], [0.12, 0.8, -0.04]], 0.0035, M.black),
  );

  /* Exhaust: chrome header, black can with chrome heat shield, upswept */
  add(
    tube([[0.27, 0.5, 0.045], [0.315, 0.45, 0.108], [0.3, 0.33, 0.128], [0.2, 0.24, 0.145], [0.0, 0.215, 0.158], [-0.14, 0.225, 0.168]], 0.0155, M.chrome, { radial: 10 }),
    loft([
      { x: -0.12, y: 0.235, z: 0.168, w: 0.04, top: 0.04, n: 2 },
      { x: -0.22, y: 0.24, z: 0.17, w: 0.05, top: 0.05, n: 2 },
      { x: -0.55, y: 0.285, z: 0.172, w: 0.056, top: 0.056, n: 2 },
      { x: -0.84, y: 0.34, z: 0.174, w: 0.054, top: 0.054, n: 2 },
      { x: -0.92, y: 0.355, z: 0.174, w: 0.04, top: 0.04, n: 2 },
    ], M.black, { steps: 5 }),
    loft([
      { x: -0.255, y: 0.244, z: 0.171, w: 0.052, top: 0.052, n: 2 },
      { x: -0.29, y: 0.247, z: 0.171, w: 0.063, top: 0.063, n: 2 },
      { x: -0.6, y: 0.294, z: 0.173, w: 0.064, top: 0.064, n: 2 },
      { x: -0.66, y: 0.303, z: 0.173, w: 0.055, top: 0.055, n: 2 },
    ], L.alloy, { steps: 4 }),
    spin([[0, 0], [0.04, 0], [0.036, 0.04], [0.024, 0.044], [0, 0.044]], M.chrome, -0.92, 0.355, 0.174, 'x', 18),
    rod([-0.45, 0.3, 0.172], [-0.5, 0.78, 0.1], 0.008, M.black),
  );

  /* Chain case, sprocket cover and levers on the left; kick lever and brake pedal on the right */
  add(
    loft([
      { x: -0.01, y: 0.335, z: -0.137, w: 0.015, top: 0.045, bot: 0.045, n: 3 },
      { x: -0.3, y: 0.338, z: -0.137, w: 0.017, top: 0.036, bot: 0.034, n: 3 },
      { x: -0.6, y: 0.318, z: -0.137, w: 0.016, top: 0.05, bot: 0.05, n: 3 },
    ], M.black, { steps: 6 }),
    spin([[0, 0], [0.058, 0], [0.062, 0.01], [0, 0.014]], M.black, -0.02, 0.335, -0.135, 'z', 20),
    rod([-0.08, 0.27, -0.12], [0.02, 0.215, -0.2], 0.007, M.chrome),
    rod([-0.1, 0.285, 0.13], [-0.19, 0.2, 0.2], 0.008, M.chrome),
    cyl(0.017, 0.045, M.black, -0.19, 0.2, 0.215, 'z', 12),
    cyl(0.014, 0.035, M.black, 0.02, 0.215, -0.215, 'z', 12),
    rod([-0.05, 0.215, 0.14], [-0.2, 0.19, 0.22], 0.006, M.black),
    rod([0.05, 0.232, 0.095], [0.03, 0.23, 0.115], 0.006, M.black),
  );

  /* Rear suspension: twin coil-over shocks and the saree guard */
  for (const s of SIDES) {
    const lo = [-0.595, 0.375, s * 0.14];
    const hi = [-0.455, 0.73, s * 0.13];
    add(
      rod(lo, hi, 0.0075, M.chrome),
      rod([lo[0] + (hi[0] - lo[0]) * 0.55, lo[1] + (hi[1] - lo[1]) * 0.55, lo[2]], hi, 0.017, M.black, 10),
      spring([lo[0] + (hi[0] - lo[0]) * 0.1, lo[1] + (hi[1] - lo[1]) * 0.1, lo[2]],
        [lo[0] + (hi[0] - lo[0]) * 0.82, lo[1] + (hi[1] - lo[1]) * 0.82, lo[2]], 0.026, 0.0038, 10, M.black),
      cyl(0.016, 0.03, M.chrome, lo[0], lo[1], lo[2], 'z', 10),
    );
  }
  // Saree guard: tubular D-frame over the upper left of the rear wheel.
  const arcPts = [];
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.82 + (i / 10) * Math.PI * 0.66;
    arcPts.push([RA + Math.sin(a) * 0.345, R - Math.cos(a) * 0.345, -0.185]);
  }
  add(tube(arcPts, 0.0065, M.black), rod(arcPts[0], arcPts[10], 0.0065, M.black));
  for (const i of [3, 5, 7]) {
    const t = i / 10;
    add(rod(arcPts[i], [arcPts[0][0] + (arcPts[10][0] - arcPts[0][0]) * t, arcPts[0][1] + (arcPts[10][1] - arcPts[0][1]) * t, -0.185], 0.0035, M.black, 4));
  }
  add(rod(arcPts[0], [-0.4, 0.4, -0.12], 0.005, M.black), rod(arcPts[10], [-0.8, 0.76, -0.1], 0.005, M.black));

  /* Front end: telescopic fork with gaiters, disc brake, yokes, mudguard */
  const gaiter = [];
  for (let i = 0; i <= 14; i++) gaiter.push([0.022 + (i % 2 ? 0.0035 : 0), i / 14]);
  for (const s of SIDES) {
    const z = s * 0.083;
    add(
      rod(fork(0, z), fork(0.4, z), 0.02, L.alloy, 12),
      rod(fork(0.36, z), fork(0.78, z), 0.0125, M.chrome, 10),
      along(fork(0.42, z), fork(0.68, z), gaiter, L.gaiter, 14),
      cyl(0.025, 0.026, L.alloy, FA, R, z * 1.06, 'z', 12),
    );
  }
  add(
    box(0.07, 0.03, 0.2, M.black, ...fork(0.7), 0.012).rotateZ(-0.43),
    box(0.075, 0.03, 0.2, M.black, ...fork(0.79), 0.012).rotateZ(-0.43),
    guard({ r: R, a0: Math.PI * 0.42, a1: Math.PI * 1.28, half: 0.05, gap: 0.02, lift: 0.02, mat: M.paint, x: FA, y: R, z: 0 }),
    rod(fork(0.34, -0.083), fork(0.34, 0.083), 0.007, M.black),
    box(0.05, 0.045, 0.026, L.castDark, FA - 0.1, R + 0.075, 0.062, 0.008), // brake calliper
    tube([[FA - 0.1, R + 0.09, 0.062], [FA - 0.17, R + 0.2, 0.07], [0.37, 0.88, 0.07], [0.31, 1.04, 0.07]], 0.0035, M.black),
  );
  const plateTilt = new THREE.Group();
  plateTilt.position.set(FA + 0.36, R + 0.1, 0);
  plateTilt.rotation.z = -0.55;
  plateTilt.add(numberPlate('KA 01 HK 9930', '+x', 0, 0, 0, { w: 0.2, commercial: false }));
  add(plateTilt);

  /* Handlebar, controls, mirrors */
  for (const s of SIDES) {
    add(
      tube([[0.2, 1.067, s * 0.345], [0.225, 1.072, s * 0.28], [0.262, 1.075, s * 0.16], [0.277, 1.072, s * 0.05], [0.278, 1.07, 0]], 0.0115, M.chrome),
      rod([0.205, 1.066, s * 0.27], [0.2, 1.065, s * 0.343], s > 0 ? 0.0185 : 0.0165, L.grip, 12),
      cyl(0.011, 0.016, M.chrome, 0.2, 1.065, s * 0.355, 'z', 10),
      box(0.04, 0.03, 0.07, M.black, 0.248, 1.062, s * 0.215, 0.01), // switchgear
      box(0.032, 0.026, 0.04, M.black, 0.255, 1.09, s * 0.19, 0.01), // lever perch
      tube([[0.25, 1.09, s * 0.19], [0.3, 1.078, s * 0.265], [0.325, 1.07, s * 0.335]], 0.0055, L.alloy),
      sphere(0.0075, M.chrome, 0.327, 1.07, s * 0.337),
      rod([0.256, 1.1, s * 0.2], [0.225, 1.24, s * 0.282], 0.0065, M.black, 6), // mirror stalk
      sphere(0.058, M.black, 0.218, 1.27, s * 0.295, [0.2, 0.74, 1.05]), // mirror housing
      tube([[0.24, 1.07, s * 0.2], [0.25, 0.98, s * 0.15], [0.32, 0.9, s * 0.07], [0.33, 0.72, 0.04]], 0.0032, M.black), // cables
    );
    const glass = mesh(new THREE.CircleGeometry(0.052, 22), M.chrome, 0.2015, 1.27, s * 0.295);
    glass.rotation.y = -Math.PI / 2;
    glass.scale.set(1.05, 0.76, 1);
    add(glass);
  }
  add(box(0.05, 0.035, 0.09, M.black, 0.278, 1.067, 0, 0.01));

  // Headlamp cowl: a small bikini fairing with the lamp, visor and instrument cluster
  const cowl = loft([
    { x: 0.265, y: 0.99, w: 0.09, top: 0.09, bot: 0.075, n: 2.7 },
    { x: 0.34, y: 1.0, w: 0.116, top: 0.098, bot: 0.088, n: 3 },
    { x: 0.44, y: 0.992, w: 0.12, top: 0.094, bot: 0.088, n: 3.2 },
    { x: 0.505, y: 0.985, w: 0.108, top: 0.084, bot: 0.08, n: 3.4 },
    { x: 0.525, y: 0.985, w: 0.095, top: 0.074, bot: 0.07, n: 3.6 },
  ], M.paint, { steps: 6 });
  add(
    cowl,
    loft([{ x: 0.5, y: 0.985, w: 0.098, top: 0.076, n: 3.8 }, { x: 0.53, y: 0.985, w: 0.092, top: 0.07, n: 3.8 }, { x: 0.538, y: 0.985, w: 0.084, top: 0.062, n: 3.8 }], M.chrome, { steps: 3 }),
    loft([{ x: 0.528, y: 0.985, w: 0.08, top: 0.058, n: 3.4 }, { x: 0.548, y: 0.985, w: 0.074, top: 0.052, n: 3.4 }, { x: 0.558, y: 0.985, w: 0.055, top: 0.034, n: 3.4 }], M.lens, { steps: 4 }),
    flare(flares, 0.62, 0.985, 0, 0.6),
  );
  for (const s of SIDES) {
    add(
      rod([0.4, 0.93, s * 0.115], [0.405, 0.9, s * 0.19], 0.0045, M.black),
      sphere(0.026, M.amber, 0.41, 0.89, s * 0.2, [1.25, 1, 1.15]),
      cyl(0.02, 0.012, M.black, 0.41, 0.89, s * 0.185, 'z', 12),
    );
  }
  // Instrument cluster with two dials and the visor
  add(loft([{ x: 0.3, y: 1.1, w: 0.095, top: 0.03, bot: 0.02, n: 2.8 }, { x: 0.37, y: 1.105, w: 0.1, top: 0.034, bot: 0.022, n: 2.8 }, { x: 0.43, y: 1.1, w: 0.085, top: 0.03, bot: 0.02, n: 2.8 }], M.black, { steps: 4 }));
  const dialNormal = new THREE.Vector3(-0.5, 0.86, 0).normalize();
  [['dialSpeed', 0.045], ['dialFuel', -0.045]].forEach(([key, z]) => {
    const dial = mesh(new THREE.CircleGeometry(0.036, 24), L[key], 0.368, 1.134, z);
    dial.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dialNormal);
    dial.castShadow = false;
    add(dial, mesh(new THREE.TorusGeometry(0.037, 0.004, 6, 24), M.chrome, 0.368, 1.134, z));
  });
  const visor = surf((u, v) => {
    const uu = u * 2 - 1;
    return [0.4 - v * 0.1 - uu * uu * 0.03, 1.1 + v * 0.17, uu * (0.105 - v * 0.015)];
  }, 8, 4, M.glass);
  visor.castShadow = false;
  add(visor);

  /* Tank: sculpted teardrop with knee recesses, pads and filler cap */
  const tank = loft([
    { x: 0.33, y: 0.935, w: 0.04, top: 0.055, bot: 0.05, n: 2.2 },
    { x: 0.28, y: 0.93, w: 0.088, top: 0.08, bot: 0.07, n: 2.3 },
    { x: 0.18, y: 0.92, w: 0.128, top: 0.1, bot: 0.09, n: 2.4 },
    { x: 0.07, y: 0.9, w: 0.128, top: 0.095, bot: 0.085, n: 2.4 },
    { x: -0.03, y: 0.88, w: 0.1, top: 0.083, bot: 0.072, n: 2.4 },
    { x: -0.1, y: 0.85, w: 0.075, top: 0.05, bot: 0.045, n: 2.4 },
    { x: -0.17, y: 0.835, w: 0.05, top: 0.03, bot: 0.03, n: 2.4 },
  ], M.paint, { steps: 7 });
  add(tank);
  const cap = surfaceAt(tank, [0.17, 2, 0], [0, -1, 0]);
  if (cap) {
    add(
      cyl(0.04, 0.012, M.chrome, 0.17, cap.point.y + 0.002, 0, 'y', 24),
      cyl(0.03, 0.006, M.black, 0.17, cap.point.y + 0.009, 0, 'y', 20),
      box(0.03, 0.006, 0.012, M.chrome, 0.17, cap.point.y + 0.014, 0, 0.002),
    );
  }
  for (const s of SIDES) {
    const hit = surfaceAt(tank, [0.03, 0.89, s * 1], [0, 0, -s]);
    if (hit) {
      const pad = mesh(new THREE.CircleGeometry(0.05, 20), M.black);
      pad.scale.set(1.35, 0.95, 1);
      pad.position.copy(hit.point).addScaledVector(hit.normal, 0.0025);
      pad.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hit.normal);
      add(pad);
    }
  }

  /* Seat, side panels, tail */
  add(loft([
    { x: -0.04, y: 0.815, w: 0.055, top: 0.05, bot: 0.05, n: 2.6 },
    { x: -0.14, y: 0.805, w: 0.108, top: 0.044, bot: 0.05, n: 2.6 },
    { x: -0.3, y: 0.812, w: 0.146, top: 0.044, bot: 0.05, n: 2.6 },
    { x: -0.455, y: 0.815, w: 0.14, top: 0.044, bot: 0.05, n: 2.6 },
    { x: -0.5, y: 0.83, w: 0.13, top: 0.044, bot: 0.05, n: 2.6 },
    { x: -0.9, y: 0.832, w: 0.12, top: 0.044, bot: 0.05, n: 2.6 },
    { x: -0.95, y: 0.815, w: 0.1, top: 0.03, bot: 0.04, n: 2.6 },
  ], M.seat, { steps: 6 }));
  for (const s of SIDES) {
    add(loft([
      { x: -0.52, y: 0.735, z: s * 0.108, w: 0.01, top: 0.03, bot: 0.026, n: 3 },
      { x: -0.4, y: 0.7, z: s * 0.114, w: 0.015, top: 0.062, bot: 0.056, n: 3 },
      { x: -0.25, y: 0.67, z: s * 0.118, w: 0.02, top: 0.092, bot: 0.088, n: 2.8 },
      { x: -0.1, y: 0.66, z: s * 0.118, w: 0.02, top: 0.1, bot: 0.09, n: 2.8 },
      { x: 0.0, y: 0.668, z: s * 0.113, w: 0.014, top: 0.07, bot: 0.06, n: 2.8 },
      { x: 0.03, y: 0.675, z: s * 0.108, w: 0.008, top: 0.04, bot: 0.03, n: 2.8 },
    ], M.paint, { steps: 6 }));
    add(
      rod([-0.5, 0.74, s * 0.12], [-0.9, 0.745, s * 0.125], 0.005, M.black),
      sphere(0.021, M.amber, -0.955, 0.665, s * 0.125, [1, 1, 1.4]),
      rod([-0.935, 0.7, s * 0.1], [-0.955, 0.665, s * 0.123], 0.004, M.black),
    );
  }
  add(
    // rear mudguard, tail extension, tail lamp and plate
    guard({ r: R, a0: Math.PI * 0.75, a1: Math.PI * 1.42, half: 0.062, gap: 0.03, lift: 0.014, mat: M.trim, x: RA, y: R }),
    loft([
      { x: -0.84, y: 0.6, w: 0.09, top: 0.012, bot: 0.012, n: 3 },
      { x: -0.93, y: 0.575, w: 0.092, top: 0.012, bot: 0.012, n: 3 },
      { x: -0.99, y: 0.5, w: 0.09, top: 0.012, bot: 0.012, n: 3 },
    ], M.trim, { steps: 4 }),
    box(0.045, 0.06, 0.15, M.tail, -0.955, 0.625, 0, 0.02),
    box(0.012, 0.02, 0.05, M.reflector, -0.958, 0.575, 0.0, 0.004),
  );
  const rearPlate = new THREE.Group();
  rearPlate.position.set(-0.992, 0.49, 0);
  rearPlate.rotation.z = 0.08;
  rearPlate.add(numberPlate(['KA 01', 'HK 9930'], '-x', 0, 0, 0, { w: 0.2, commercial: false, lines: 2 }));
  add(rearPlate);

  /* Stands, pegs */
  for (const s of SIDES) {
    add(
      rod([-0.14, 0.3, s * 0.1], [-0.2, 0.06, s * 0.17], 0.013, M.black, 8),
      box(0.07, 0.014, 0.05, M.black, -0.21, 0.008, s * 0.17),
      rod([0.0, 0.265, s * 0.1], [0.0, 0.265, s * 0.19], 0.011, M.black),
      cyl(0.015, 0.05, M.black, 0.0, 0.265, s * 0.2, 'z', 10),
      rod([-0.38, 0.4, s * 0.1], [-0.38, 0.4, s * 0.15], 0.01, M.black),
      cyl(0.013, 0.04, M.black, -0.38, 0.4, s * 0.17, 'z', 10),
    );
  }
  add(
    rod([-0.2, 0.03, -0.17], [-0.2, 0.03, 0.17], 0.011, M.black),
    rod([-0.03, 0.27, -0.12], [-0.3, 0.21, -0.17], 0.01, M.black),
    box(0.04, 0.012, 0.03, M.black, -0.32, 0.207, -0.173, 0.004),
  );
  // Crash guard hoops
  for (const s of SIDES) add(tube([[0.25, 0.66, s * 0.04], [0.34, 0.56, s * 0.2], [0.33, 0.4, s * 0.25], [0.2, 0.27, s * 0.14]], 0.0115, M.chrome));

  /* Delivery box: hollow rounded shell on a carrier, with a hinged lid */
  const BX = -0.67;
  const BY = 0.87;
  const S = 0.46;
  const T = 0.024;
  const H = 0.4;
  add(
    tube([[-0.43, BY - 0.02, 0.17], [-0.93, BY - 0.02, 0.17], [-0.975, BY - 0.02, 0], [-0.93, BY - 0.02, -0.17], [-0.43, BY - 0.02, -0.17]], 0.01, M.black),
    box(0.5, 0.018, 0.36, M.black, BX, BY - 0.012, 0, 0.006),
  );
  for (const s of SIDES) {
    add(rod([-0.45, BY - 0.02, s * 0.17], [-0.52, 0.78, s * 0.115], 0.007, M.black), rod([-0.9, BY - 0.02, s * 0.17], [-0.85, 0.78, s * 0.105], 0.007, M.black));
  }
  const rr = (w, d, r) => {
    const sh = new THREE.Shape();
    const x = -w / 2;
    const y = -d / 2;
    sh.moveTo(x + r, y);
    sh.lineTo(x + w - r, y);
    sh.quadraticCurveTo(x + w, y, x + w, y + r);
    sh.lineTo(x + w, y + d - r);
    sh.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    sh.lineTo(x + r, y + d);
    sh.quadraticCurveTo(x, y + d, x, y + d - r);
    sh.lineTo(x, y + r);
    sh.quadraticCurveTo(x, y, x + r, y);
    return sh;
  };
  const wallShape = rr(S - 0.016, S - 0.016, 0.034);
  wallShape.holes.push(rr(S - 2 * T + 0.016, S - 2 * T + 0.016, 0.014));
  const wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: H - 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2, curveSegments: 6 });
  wallGeo.rotateX(-Math.PI / 2);
  add(
    mesh(wallGeo, M.accent, BX, BY + T + 0.01, 0),
    box(S, T, S, M.accent, BX, BY + T / 2, 0, 0.012),
    box(S - 2 * T + 0.004, 0.004, S - 2 * T + 0.004, M.trim, BX, BY + T + 0.002, 0),
  );
  const panels = [[0, S / 2 + 0.003, '+z'], [0, -S / 2 - 0.003, '-z']];
  for (const [, z, dir] of panels) {
    add(
      box(0.38, 0.14, 0.006, M.paint, BX, BY + 0.25, z, 0.01),
      wordmark(0.33, dir, BX, BY + 0.25, z + Math.sign(z) * 0.0045),
      box(S - 0.04, 0.026, 0.004, M.tapeWhite, BX, BY + 0.115, z * 0.999),
      box(S - 0.04, 0.026, 0.004, M.tapeRed, BX, BY + 0.085, z * 0.999),
    );
  }
  add(
    box(0.006, 0.14, 0.38, M.paint, BX - S / 2 - 0.003, BY + 0.25, 0, 0.01),
    wordmark(0.33, '-x', BX - S / 2 - 0.0075, BY + 0.25, 0),
    box(0.004, 0.026, S - 0.04, M.tapeWhite, BX - S / 2 - 0.002, BY + 0.115, 0),
    box(0.004, 0.026, S - 0.04, M.tapeRed, BX - S / 2 - 0.002, BY + 0.085, 0),
    box(0.03, 0.05, 0.05, M.chrome, BX + S / 2 + 0.004, BY + H - 0.04, 0, 0.008), // latch keeper
  );
  const lid = new THREE.Group();
  lid.position.set(BX - S / 2 - 0.012, BY + T + H, 0);
  lid.userData.dynamic = true;
  const lidGeo = new THREE.ExtrudeGeometry(rr(S + 0.026, S + 0.026, 0.045), { depth: 0.022, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 3, curveSegments: 6 });
  lidGeo.rotateX(-Math.PI / 2);
  lidGeo.translate((S + 0.026) / 2, 0.006, 0);
  lid.add(
    mesh(lidGeo, M.accent),
    box(0.3, 0.006, 0.12, M.paint, S / 2 + 0.012, 0.05, 0, 0.003),
    box(0.034, 0.032, 0.12, M.black, S + 0.02, 0.02, 0, 0.008),
    box(0.03, 0.028, 0.06, M.chrome, S + 0.032, 0.012, 0, 0.006),
    cyl(0.011, 0.14, M.chrome, 0.0, 0.0, 0, 'z', 10),
  );
  const lidMark = wordmark(0.26, '+y', S / 2 + 0.012, 0.0545, 0);
  lid.add(lidMark);
  bake(lid);
  g.add(lid);

  const load = new THREE.Group();
  g.add(load);
  const FLOOR = BY + T;
  place(cargo, load, carton(0.2, 0.15, 0.26), BX - 0.09, FLOOR, -0.07);
  place(cargo, load, carton(0.17, 0.2, 0.2), BX + 0.1, FLOOR, 0.09, 0.1);
  place(cargo, load, carton(0.19, 0.1, 0.22), BX - 0.09, FLOOR + 0.15, -0.06, 0.15);
  place(cargo, load, carton(0.14, 0.12, 0.16), BX + 0.09, FLOOR + 0.2, 0.09, -0.2);

  g.add(contactShadow(2.6, 1.5));
  bake(g);

  return {
    group: g, wheels, flares, cargo,
    setBay: (t) => { lid.rotation.z = t * 1.9; },
    size: { length: 2.0, width: 0.74, height: 1.38 },
    bayYaw: 2.2,
  };
}
