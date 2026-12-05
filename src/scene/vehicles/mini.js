import * as THREE from 'three';
import {
  M, box, cyl, limb, tube, sphere, shell, arch, dropside, wheel, addWheels, steeringWheel, numberPlate, wordmark, flare,
  carton, sack, crate, place, bake, contactShadow,
} from '../kit.js';

// Ace-class mini truck ("chhota hathi"): 3.8 m long, 1.5 m wide, 750 kg on a 7 ft drop-side deck.
export function buildMini() {
  const g = new THREE.Group();
  const wheels = [];
  const flares = [];
  const cargo = [];
  const W = 1.5;
  const FA = 1.22;
  const RA = -0.88;
  const R = 0.275;

  /* Chassis and running gear */
  for (const s of [-1, 1]) {
    g.add(box(2.7, 0.1, 0.06, M.chassis, -0.52, 0.5, s * 0.33));
    for (const [len, y] of [[0.92, R + 0.075], [0.7, R + 0.045], [0.46, R + 0.015]]) {
      g.add(box(len, 0.024, 0.06, M.chassis, RA, y, s * 0.42)); // leaf pack
    }
    g.add(box(0.012, 0.3, 0.26, M.flap, RA - 0.36, 0.3, s * 0.6));
  }
  for (const x of [-1.8, -1.2, -0.3, 0.3]) g.add(box(0.06, 0.08, 0.7, M.chassis, x, 0.5, 0));
  g.add(cyl(0.04, 1.2, M.chassis, RA, R, 0, 'z'));
  g.add(sphere(0.12, M.chassis, RA, R, 0.04, [1, 1, 0.9]));
  g.add(cyl(0.025, 1.7, M.chassis, 0.0, 0.33, 0.04, 'x', 10)); // prop shaft
  g.add(box(0.5, 0.2, 0.22, M.black, -0.08, 0.42, -0.56, 0.05)); // fuel tank
  g.add(box(0.3, 0.2, 0.18, M.black, 0.02, 0.42, 0.58, 0.03)); // battery box
  g.add(cyl(0.065, 0.42, M.chassis, -0.25, 0.34, 0.22, 'x', 14));
  g.add(tube([[0.5, 0.36, 0.2], [-0.1, 0.34, 0.22], [-1.0, 0.36, 0.3], [-1.55, 0.38, 0.5]], 0.022, M.chassis));
  g.add(box(0.74, 0.32, W - 0.52, M.trim, FA, 0.5, 0)); // closes the view through the arches
  const spare = new THREE.Group();
  spare.position.set(-1.5, 0.5, 0);
  spare.rotation.x = Math.PI / 2;
  spare.add(wheel({ r: R, w: 0.15, rimR: 0.16 }));
  g.add(spare);

  /* Cab */
  const cab = shell({
    width: W - 0.02,
    corners: [
      [0.4, 0.44],
      ...arch(FA, R, 0.37, 0.44),
      [1.8, 0.44],
      [1.9, 0.5, 0.04],
      [1.905, 0.8, 0.05],
      [1.84, 1.02, 0.07],
      [1.66, 1.1, 0.03, 'screen'],
      [1.26, 1.74, 0.1],
      [0.4, 1.82, 0.07],
    ],
    holes: [[[0.6, 1.14], [1.5, 1.14], [1.22, 1.66], [0.6, 1.66]]],
  });
  g.add(cab);
  const Z = (W - 0.02) / 2;

  g.add(box(1.3, 0.04, 1.3, M.trim, 1.05, 0.58, 0)); // floor
  g.add(box(0.26, 0.22, 1.3, M.black, 1.5, 1.0, 0, 0.06)); // dashboard
  for (const z of [-0.34, 0.34]) {
    g.add(box(0.44, 0.12, 0.44, M.seat, 0.86, 0.74, z, 0.04));
    const back = box(0.11, 0.52, 0.44, M.seat, 0.6, 1.04, z, 0.04);
    back.rotation.z = 0.12;
    g.add(back);
    g.add(box(0.08, 0.16, 0.24, M.seat, 0.55, 1.4, z, 0.03));
  }
  g.add(steeringWheel(0.165, [1.44, 0.96, 0.34], [1.24, 1.13, 0.34]));

  // Front end
  g.add(box(0.12, 0.2, W + 0.02, M.black, 1.9, 0.5, 0, 0.045)); // bumper
  g.add(box(0.05, 0.05, W - 0.5, M.black, 1.88, 0.38, 0, 0.02));
  g.add(numberPlate('KA 05 AG 4821', '+x', 1.964, 0.5, 0, { w: 0.42 }));
  g.add(box(0.03, 0.13, 0.76, M.black, 1.915, 0.75, 0, 0.012)); // grille
  g.add(box(0.012, 0.022, 0.62, M.chrome, 1.932, 0.775, 0));
  for (const y of [0.715, 0.74]) g.add(box(0.012, 0.008, 0.62, M.trim, 1.932, y, 0));
  for (const s of [-1, 1]) {
    g.add(box(0.05, 0.19, 0.3, M.chrome, 1.895, 0.79, s * 0.54, 0.045));
    g.add(box(0.03, 0.165, 0.275, M.lens, 1.918, 0.79, s * 0.54, 0.04));
    g.add(flare(flares, 1.96, 0.79, s * 0.54, 0.75));
    g.add(box(0.03, 0.055, 0.12, M.amber, 1.925, 0.63, s * 0.6, 0.012));
    g.add(box(0.02, 0.03, 0.05, M.amber, 1.62, 0.9, s * (Z + 0.006), 0.008)); // side repeater
    g.add(limb([1.653, 1.13, s * 0.3 - 0.06], [1.463, 1.435, s * 0.3 + 0.1], 0.008, M.black)); // wiper
    g.add(tube([[1.5, 1.22, s * Z], [1.58, 1.3, s * (Z + 0.1)], [1.6, 1.38, s * (Z + 0.17)]], 0.012, M.black));
    g.add(box(0.045, 0.2, 0.13, M.black, 1.6, 1.42, s * (Z + 0.19), 0.02));
    g.add(box(0.004, 0.17, 0.105, M.chrome, 1.575, 1.42, s * (Z + 0.19)));
    g.add(box(0.11, 0.028, 0.02, M.black, 0.68, 1.03, s * (Z + 0.008), 0.008)); // door handle
    g.add(box(0.008, 1.2, 0.004, M.trim, 0.56, 1.12, s * (Z + 0.001))); // door shut lines
    g.add(box(0.008, 0.42, 0.004, M.trim, 1.6, 0.87, s * (Z + 0.001)));
    g.add(box(0.7, 0.008, 0.004, M.trim, 0.91, 1.72, s * (Z + 0.001)));
    g.add(wordmark(0.56, s > 0 ? '+z' : '-z', 0.96, 0.9, s * (Z + 0.003)));
  }
  g.add(box(0.02, 0.32, 0.9, M.glass, 0.392, 1.42, 0)); // rear cab window

  /* Load deck */
  const FLOOR = 0.74;
  g.add(box(2.26, 0.05, W, M.deck, -0.76, FLOOR - 0.025, 0));
  for (const x of [-1.8, -1.3, -0.76, -0.22, 0.3]) g.add(box(0.05, 0.07, W - 0.04, M.chassis, x, FLOOR - 0.085, 0));
  for (const s of [-1, 1]) {
    const side = dropside(2.2, 0.3);
    side.position.set(-0.76, FLOOR, s * (W / 2 - 0.022));
    g.add(side);
    g.add(box(2.2, 0.04, 0.004, M.tapeYellow, -0.76, FLOOR - 0.03, s * (W / 2 + 0.002)));
    for (const x of [-1.5, -0.76, -0.02]) g.add(box(0.03, 0.03, 0.03, M.chassis, x, FLOOR - 0.07, s * (W / 2 + 0.012))); // rope hooks
    g.add(box(0.05, 0.38, 0.05, M.paint, -1.865, FLOOR + 0.15, s * (W / 2 - 0.025))); // corner posts
    g.add(box(0.05, 0.38, 0.05, M.paint, 0.345, FLOOR + 0.15, s * (W / 2 - 0.025)));
    // Tail lamps hang under the deck
    g.add(box(0.05, 0.11, 0.13, M.tail, -1.9, 0.6, s * 0.63, 0.015));
    g.add(box(0.05, 0.11, 0.07, M.amber, -1.9, 0.6, s * 0.52, 0.015));
    g.add(box(0.02, 0.05, 0.05, M.reflector, -1.9, 0.48, s * 0.66));
  }
  const head = dropside(W - 0.1, 0.34);
  head.position.set(0.345, FLOOR, 0);
  head.rotation.y = Math.PI / 2;
  g.add(head);
  // Cab guard frame
  for (const s of [-1, 1]) g.add(limb([0.345, 1.06, s * 0.68], [0.345, 1.6, s * 0.68], 0.02, M.paint));
  for (const y of [1.22, 1.42, 1.62]) g.add(limb([0.345, y, -0.68], [0.345, y, 0.68], 0.016, M.paint));
  g.add(box(0.06, 0.1, W - 0.04, M.chassis, -1.87, 0.63, 0));
  g.add(box(0.05, 0.06, W - 0.2, M.chevron, -1.89, 0.47, 0));
  g.add(numberPlate('KA 05 AG 4821', '-x', -1.905, 0.62, 0, { w: 0.4 }));

  // Tailgate, hinged along the deck edge
  const gate = new THREE.Group();
  gate.position.set(-1.89, FLOOR, 0);
  gate.userData.dynamic = true;
  const gatePanel = dropside(W - 0.1, 0.3);
  gatePanel.rotation.y = Math.PI / 2;
  gate.add(gatePanel);
  gate.add(wordmark(0.8, '-x', -0.024, 0.15, 0));
  gate.add(box(0.004, 0.035, W - 0.14, M.tapeRed, -0.024, 0.03, 0));
  g.add(gate);

  /* Cargo */
  const load = new THREE.Group();
  g.add(load);
  place(cargo, load, carton(0.5, 0.4, 0.44), 0.02, FLOOR, -0.42);
  place(cargo, load, carton(0.5, 0.4, 0.44), 0.02, FLOOR, 0.06);
  place(cargo, load, carton(0.46, 0.34, 0.4), 0.0, FLOOR + 0.4, -0.2, 0.12);
  place(cargo, load, crate(), -0.52, FLOOR, -0.46);
  place(cargo, load, crate(), -0.52, FLOOR + 0.29, -0.46);
  place(cargo, load, carton(0.56, 0.5, 0.5), -0.56, FLOOR, 0.36, -0.06);
  place(cargo, load, sack(), -1.14, FLOOR, -0.3, 0.1);
  place(cargo, load, sack(), -1.16, FLOOR + 0.17, -0.26, -0.15);
  place(cargo, load, sack(), -1.12, FLOOR, 0.36, 1.5);
  place(cargo, load, carton(0.4, 0.3, 0.34), -1.55, FLOOR, 0.36, 0.2);
  place(cargo, load, carton(0.36, 0.26, 0.3), -1.56, FLOOR, -0.38, -0.1);

  addWheels(g, wheels, [
    [FA, 0.64, { r: R, w: 0.15, rimR: 0.16 }], [FA, -0.64, { r: R, w: 0.15, rimR: 0.16 }],
    [RA, 0.64, { r: R, w: 0.15, rimR: 0.16 }], [RA, -0.64, { r: R, w: 0.15, rimR: 0.16 }],
  ]);
  g.add(contactShadow(5.2, 2.6));
  bake(g);

  return {
    group: g, wheels, flares, cargo,
    setBay: (t) => { gate.rotation.z = t * 1.57; },
    size: { length: 3.8, width: 1.5, height: 1.84 },
    bayYaw: 2.5,
  };
}
