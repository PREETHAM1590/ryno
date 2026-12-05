import * as THREE from 'three';
import {
  M, box, cyl, limb, tube, shell, dropside, addWheels, numberPlate, wordmark, flare, mesh,
  carton, waterJar, place, bake, contactShadow,
} from '../kit.js';

// Cargo three-wheeler in the Ape / Maxima mould: open-sided cab, handlebar steering,
// single front wheel and a 5 ft drop-side deck carrying about 500 kg.
export function buildTrike() {
  const g = new THREE.Group();
  const wheels = [];
  const flares = [];
  const cargo = [];
  const CAB = 1.24;
  const DECK = 1.46;
  const FA = 1.2;
  const RA = -0.72;
  const R = 0.235;

  /* Chassis */
  for (const s of [-1, 1]) {
    g.add(box(2.3, 0.08, 0.05, M.chassis, -0.38, 0.42, s * 0.34));
    for (const [len, y] of [[0.8, R + 0.06], [0.56, R + 0.034]]) g.add(box(len, 0.022, 0.05, M.chassis, RA, y, s * 0.5));
    g.add(box(0.012, 0.26, 0.2, M.flap, RA - 0.31, 0.27, s * 0.63));
    // Mudguards over the rear wheels
    const guard = mesh(new THREE.TorusGeometry(R + 0.05, 0.02, 6, 18, Math.PI), M.black, RA, R, s * 0.63);
    guard.scale.z = 4.2;
    g.add(guard);
  }
  for (const x of [-1.4, -0.72, 0.0]) g.add(box(0.05, 0.07, 0.68, M.chassis, x, 0.42, 0));
  g.add(cyl(0.035, 1.2, M.chassis, RA, R, 0, 'z'));
  g.add(box(0.62, 0.28, 0.56, M.black, -0.3, 0.38, 0, 0.04)); // motor and battery box
  g.add(box(0.5, 0.004, 0.44, M.chassis, -0.3, 0.522, 0));

  /* Cab: open door apertures instead of doors */
  const cab = shell({
    width: CAB,
    t: 0.05,
    bevel: 0.025,
    sideGlass: false,
    holeRadius: 0.07,
    pillar: 0.07,
    corners: [
      [0.16, 0.4],
      [0.8, 0.4, 0.03],
      [0.92, 0.54, 0.04],
      [1.52, 0.54, 0.05],
      [1.6, 0.98, 0.1],
      [1.5, 1.1, 0.04, 'screen'],
      [1.26, 1.7, 0.08],
      [0.16, 1.74, 0.06],
    ],
    holes: [[[0.28, 0.5], [0.76, 0.5], [1.1, 1.0], [1.42, 1.13], [1.2, 1.62], [0.28, 1.62]]],
  });
  g.add(cab);
  const Z = CAB / 2;

  // Bench, handlebar and instrument pod
  g.add(box(0.4, 0.3, 1.02, M.black, 0.47, 0.57, 0));
  g.add(box(0.42, 0.13, 1.04, M.seat, 0.47, 0.78, 0, 0.05));
  g.add(box(0.09, 0.44, 1.04, M.seat, 0.24, 1.08, 0, 0.04));
  g.add(limb([1.16, 0.6, 0], [0.98, 1.06, 0], 0.022, M.black));
  g.add(tube([[0.92, 1.07, -0.3], [0.97, 1.09, -0.14], [1.0, 1.08, 0], [0.97, 1.09, 0.14], [0.92, 1.07, 0.3]], 0.013, M.chrome));
  for (const s of [-1, 1]) g.add(cyl(0.02, 0.11, M.black, 0.915, 1.068, s * 0.33, 'z', 10));
  g.add(box(0.1, 0.07, 0.16, M.black, 1.06, 1.1, 0, 0.025));
  g.add(box(0.02, 0.4, 0.8, M.glass, 0.15, 1.36, 0)); // rear cab window

  // Front end: twin round lamps, indicators, plate, wiper
  for (const s of [-1, 1]) {
    g.add(cyl(0.092, 0.07, M.chrome, 1.575, 0.86, s * 0.37, 'x', 22));
    g.add(cyl(0.078, 0.02, M.lens, 1.613, 0.86, s * 0.37, 'x', 22));
    g.add(flare(flares, 1.66, 0.86, s * 0.37, 0.6));
    g.add(cyl(0.035, 0.03, M.amber, 1.585, 0.7, s * 0.48, 'x', 14));
    g.add(tube([[1.42, 1.2, s * Z], [1.48, 1.26, s * (Z + 0.1)], [1.5, 1.32, s * (Z + 0.15)]], 0.01, M.black));
    g.add(box(0.035, 0.16, 0.1, M.black, 1.5, 1.36, s * (Z + 0.16), 0.02));
    g.add(box(0.004, 0.135, 0.08, M.chrome, 1.481, 1.36, s * (Z + 0.16)));
    g.add(limb([1.2, R, s * 0.085], [1.11, 0.62, s * 0.085], 0.02, M.steel)); // fork legs
    g.add(wordmark(0.44, s > 0 ? '+z' : '-z', 1.24, 0.76, s * (Z + 0.003)));
  }
  g.add(box(0.03, 0.05, 0.9, M.black, 1.565, 0.6, 0, 0.012)); // bumper strip
  g.add(numberPlate('KA 03 AE 7714', '+x', 1.584, 0.7, 0, { w: 0.34 }));
  g.add(limb([1.508, 1.13, 0.0], [1.39, 1.42, 0.16], 0.008, M.black)); // wiper
  const fender = mesh(new THREE.TorusGeometry(R + 0.04, 0.026, 6, 18, Math.PI), M.paint, FA, R, 0);
  fender.scale.z = 3.4;
  g.add(fender);

  /* Load deck */
  const FLOOR = 0.66;
  g.add(box(1.66, 0.045, DECK, M.deck, -0.7, FLOOR - 0.022, 0));
  for (const x of [-1.45, -1.0, -0.5, 0.05]) g.add(box(0.045, 0.06, DECK - 0.04, M.chassis, x, FLOOR - 0.075, 0));
  for (const s of [-1, 1]) {
    const side = dropside(1.6, 0.3);
    side.position.set(-0.7, FLOOR, s * (DECK / 2 - 0.022));
    g.add(side);
    g.add(box(1.6, 0.035, 0.004, M.tapeYellow, -0.7, FLOOR - 0.03, s * (DECK / 2 + 0.002)));
    g.add(box(0.045, 0.37, 0.045, M.paint, -1.508, FLOOR + 0.15, s * (DECK / 2 - 0.023)));
    g.add(box(0.045, 0.37, 0.045, M.paint, 0.108, FLOOR + 0.15, s * (DECK / 2 - 0.023)));
    g.add(box(0.04, 0.1, 0.1, M.tail, -1.535, 0.54, s * 0.62, 0.012));
    g.add(box(0.04, 0.1, 0.06, M.amber, -1.535, 0.54, s * 0.53, 0.012));
    g.add(limb([0.108, 0.98, s * 0.66], [0.108, 1.52, s * 0.66], 0.018, M.paint)); // cab guard
  }
  const head = dropside(DECK - 0.1, 0.32);
  head.position.set(0.108, FLOOR, 0);
  head.rotation.y = Math.PI / 2;
  g.add(head);
  for (const y of [1.14, 1.34, 1.54]) g.add(limb([0.108, y, -0.66], [0.108, y, 0.66], 0.015, M.paint));
  g.add(box(0.05, 0.09, DECK - 0.04, M.chassis, -1.505, 0.57, 0));
  g.add(box(0.04, 0.05, DECK - 0.3, M.chevron, -1.52, 0.45, 0));
  g.add(numberPlate('KA 03 AE 7714', '-x', -1.535, 0.56, 0, { w: 0.36 }));

  const gate = new THREE.Group();
  gate.position.set(-1.53, FLOOR, 0);
  gate.userData.dynamic = true;
  const gatePanel = dropside(DECK - 0.1, 0.3);
  gatePanel.rotation.y = Math.PI / 2;
  gate.add(gatePanel);
  gate.add(wordmark(0.74, '-x', -0.024, 0.15, 0));
  gate.add(box(0.004, 0.03, DECK - 0.14, M.tapeRed, -0.024, 0.028, 0));
  g.add(gate);

  /* Cargo: 20 litre water cans and a few cartons */
  const load = new THREE.Group();
  g.add(load);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) place(cargo, load, waterJar(), -0.12 - i * 0.3, FLOOR, -0.42 + j * 0.3);
  }
  place(cargo, load, carton(0.44, 0.36, 0.4), -1.2, FLOOR, -0.36, 0.08);
  place(cargo, load, carton(0.44, 0.36, 0.4), -1.22, FLOOR, 0.12, -0.05);
  place(cargo, load, carton(0.38, 0.28, 0.34), -1.2, FLOOR + 0.36, -0.14, 0.2);
  place(cargo, load, carton(0.3, 0.3, 0.3), -0.3, FLOOR, 0.52);

  addWheels(g, wheels, [
    [FA, 0.0001, { r: R, w: 0.12, rimR: 0.135 }],
    [RA, 0.63, { r: R, w: 0.12, rimR: 0.135 }], [RA, -0.63, { r: R, w: 0.12, rimR: 0.135 }],
  ]);
  g.add(contactShadow(4.4, 2.5));
  bake(g);

  return {
    group: g, wheels, flares, cargo,
    setBay: (t) => { gate.rotation.z = t * 1.57; },
    size: { length: 3.15, width: 1.46, height: 1.75 },
    bayYaw: 2.5,
  };
}
