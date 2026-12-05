import * as THREE from 'three';
import {
  M, box, cyl, limb, tube, sphere, plate, mesh, addWheels, numberPlate, wordmark, flare, carton, place, bake,
  contactShadow,
} from '../kit.js';

// 100 cc commuter motorcycle, the backbone of Indian last-mile delivery, parked on its
// centre stand with an insulated delivery box on the pillion seat.
export function buildBike() {
  const g = new THREE.Group();
  const wheels = [];
  const flares = [];
  const cargo = [];
  const FA = 0.64;
  const RA = -0.62;
  const R = 0.3;

  /* Frame */
  g.add(limb([0.37, 0.93, 0], [0.2, 0.5, 0], 0.022, M.black)); // down tube
  g.add(limb([0.35, 0.96, 0], [-0.16, 0.74, 0], 0.024, M.black)); // backbone
  for (const s of [-1, 1]) {
    g.add(limb([-0.14, 0.74, s * 0.09], [-0.9, 0.78, s * 0.09], 0.014, M.black)); // seat rails
    g.add(limb([-0.12, 0.4, s * 0.1], [-0.62, 0.74, s * 0.1], 0.013, M.black)); // seat stays
    g.add(limb([-0.12, 0.36, s * 0.115], [RA, R, s * 0.115], 0.02, M.black)); // swingarm
    // Twin rear shocks with exposed springs
    g.add(limb([-0.58, 0.36, s * 0.14], [-0.44, 0.73, s * 0.14], 0.011, M.chrome));
    for (let i = 0; i < 9; i++) {
      const t = 0.22 + i * 0.085;
      const coil = mesh(new THREE.TorusGeometry(0.026, 0.006, 6, 14), M.accent,
        -0.58 + 0.14 * t, 0.36 + 0.37 * t, s * 0.14);
      coil.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.14, 0.37, 0).normalize());
      g.add(coil);
    }
    g.add(limb([-0.02, 0.3, s * 0.14], [-0.02, 0.3, s * 0.25], 0.014, M.black)); // rider pegs
    g.add(limb([-0.4, 0.42, s * 0.14], [-0.4, 0.42, s * 0.23], 0.012, M.black)); // pillion pegs
    // Centre stand
    g.add(limb([-0.14, 0.3, s * 0.1], [-0.2, 0.02, s * 0.17], 0.014, M.black));
    g.add(box(0.07, 0.014, 0.05, M.black, -0.21, 0.008, s * 0.17));
    // Crash guard: the chrome hoop every Indian commuter bike wears
    g.add(tube([[0.25, 0.64, s * 0.03], [0.33, 0.56, s * 0.2], [0.31, 0.38, s * 0.25], [0.2, 0.27, s * 0.12]], 0.012, M.chrome));
  }
  g.add(limb([-0.2, 0.03, -0.17], [-0.2, 0.03, 0.17], 0.012, M.black));
  g.add(limb([-0.03, 0.27, -0.13], [-0.32, 0.2, -0.16], 0.01, M.black)); // side stand, folded

  /* Engine and exhaust */
  g.add(box(0.36, 0.2, 0.24, M.engine, 0.0, 0.37, 0, 0.07)); // crankcase
  g.add(cyl(0.1, 0.03, M.engine, -0.03, 0.37, 0.125, 'z', 22));
  g.add(cyl(0.085, 0.03, M.black, 0.02, 0.37, -0.125, 'z', 22));
  const barrel = new THREE.Group();
  barrel.position.set(0.15, 0.43, 0);
  barrel.rotation.z = 0.3;
  for (let i = 0; i < 7; i++) barrel.add(box(0.014, 0.17, 0.17, M.engine, 0.02 + i * 0.026, 0, 0, 0.004));
  barrel.add(box(0.2, 0.11, 0.11, M.engine, 0.1, 0, 0));
  barrel.add(box(0.07, 0.15, 0.16, M.engine, 0.23, 0, 0, 0.02));
  g.add(barrel);
  g.add(box(0.14, 0.12, 0.1, M.black, -0.04, 0.56, 0, 0.03)); // air box
  g.add(tube([[0.37, 0.5, 0.04], [0.42, 0.36, 0.11], [0.26, 0.24, 0.15], [-0.18, 0.25, 0.16]], 0.017, M.chrome));
  g.add(limb([-0.2, 0.26, 0.165], [-0.82, 0.36, 0.175], 0.047, M.black)); // silencer
  const shield = box(0.36, 0.05, 0.012, M.chrome, -0.5, 0.325, 0.224, 0.006);
  shield.rotation.z = -0.16;
  g.add(shield);
  const chainCase = box(0.5, 0.075, 0.02, M.black, -0.37, 0.34, -0.135, 0.008);
  chainCase.rotation.z = -0.12;
  g.add(chainCase);

  /* Front end */
  for (const s of [-1, 1]) {
    g.add(limb([FA, R, s * 0.085], [0.5, 0.63, s * 0.085], 0.024, M.engine)); // fork lowers
    g.add(limb([0.5, 0.63, s * 0.085], [0.38, 0.95, s * 0.085], 0.016, M.chrome));
    g.add(limb([0.46, 0.9, s * 0.13], [0.46, 0.9, s * 0.2], 0.008, M.black));
    g.add(sphere(0.026, M.amber, 0.46, 0.9, s * 0.21, [1.3, 1, 1]));
    g.add(cyl(0.02, 0.12, M.black, 0.27, 1.085, s * 0.33, 'z', 10)); // grips
    g.add(limb([0.33, 1.09, s * 0.22], [0.3, 1.075, s * 0.37], 0.006, M.steel)); // levers
    g.add(tube([[0.34, 1.1, s * 0.2], [0.33, 1.2, s * 0.24], [0.3, 1.3, s * 0.3]], 0.006, M.black));
    g.add(box(0.02, 0.085, 0.13, M.black, 0.3, 1.32, s * 0.31, 0.02));
  }
  g.add(box(0.07, 0.035, 0.24, M.black, 0.39, 0.955, 0, 0.012)); // yokes
  g.add(box(0.07, 0.03, 0.24, M.black, 0.45, 0.78, 0, 0.012));
  g.add(tube([[0.27, 1.085, -0.3], [0.33, 1.1, -0.17], [0.38, 1.03, 0], [0.33, 1.1, 0.17], [0.27, 1.085, 0.3]], 0.012, M.chrome));
  // Headlamp fairing with the rectangular lamp and a small visor
  g.add(box(0.19, 0.24, 0.25, M.paint, 0.5, 1.0, 0, 0.08));
  g.add(box(0.03, 0.14, 0.18, M.chrome, 0.585, 1.0, 0, 0.03));
  g.add(box(0.02, 0.125, 0.165, M.lens, 0.6, 1.0, 0, 0.028));
  g.add(flare(flares, 0.66, 1.0, 0, 0.55));
  const visor = box(0.012, 0.12, 0.22, M.glass, 0.47, 1.16, 0);
  visor.rotation.z = 0.5;
  visor.castShadow = false;
  g.add(visor);
  g.add(box(0.1, 0.05, 0.2, M.black, 0.4, 1.1, 0, 0.02)); // instruments
  const frontGuard = mesh(new THREE.TorusGeometry(R + 0.03, 0.022, 6, 22, 2.0), M.paint, FA, R, 0);
  frontGuard.rotation.z = 0.45;
  frontGuard.scale.z = 3;
  g.add(frontGuard);
  g.add(cyl(0.075, 0.1, M.engine, FA, R, 0, 'z', 20)); // brake drums
  g.add(cyl(0.075, 0.11, M.engine, RA, R, 0, 'z', 20));

  /* Bodywork */
  const tank = mesh(new THREE.CapsuleGeometry(0.125, 0.26, 8, 18), M.paint, 0.1, 0.87, 0);
  tank.rotation.z = Math.PI / 2 - 0.1;
  tank.scale.set(1, 1, 1.12);
  g.add(tank);
  g.add(cyl(0.032, 0.02, M.chrome, 0.16, 0.997, 0, 'y', 16));
  for (const s of [-1, 1]) {
    g.add(box(0.2, 0.09, 0.012, M.black, 0.0, 0.83, s * 0.143, 0.006)); // knee pads
    g.add(plate([[-0.44, 0.75], [-0.1, 0.75], [-0.08, 0.56], [-0.34, 0.5]], 0.04, 0.02, M.paint, s * 0.125, 0.006));
    g.add(sphere(0.022, M.amber, -0.9, 0.7, s * 0.15, [1.3, 1, 1]));
    g.add(limb([-0.9, 0.7, s * 0.08], [-0.9, 0.7, s * 0.14], 0.007, M.black));
  }
  const seat = box(0.76, 0.09, 0.25, M.seat, -0.5, 0.815, 0, 0.045);
  seat.rotation.z = -0.03;
  g.add(seat);
  g.add(box(0.34, 0.1, 0.2, M.paint, -0.74, 0.73, 0, 0.045)); // tail cowl
  g.add(box(0.04, 0.06, 0.13, M.tail, -0.915, 0.735, 0, 0.02));
  const rearGuard = mesh(new THREE.TorusGeometry(R + 0.035, 0.022, 6, 22, 2.1), M.black, RA, R, 0);
  rearGuard.rotation.z = 1.25;
  rearGuard.scale.z = 3.2;
  g.add(rearGuard);
  const tailPlate = numberPlate(['KA 01', 'HK 9930'], '-x', -0.985, 0.55, 0, { w: 0.2, commercial: false, lines: 2 });
  g.add(tailPlate);
  g.add(numberPlate('KA 01 HK 9930', '+x', 0.612, 0.86, 0, { w: 0.2, commercial: false }));
  g.add(tube([[-0.58, 0.82, 0.15], [-0.9, 0.87, 0.14], [-0.97, 0.88, 0], [-0.9, 0.87, -0.14], [-0.58, 0.82, -0.15]], 0.011, M.black));
  // Saree guard over the left of the rear wheel
  g.add(tube([[-0.36, 0.6, -0.17], [-0.58, 0.64, -0.18], [-0.82, 0.48, -0.18], [-0.74, 0.3, -0.17], [-0.46, 0.3, -0.17]], 0.006, M.black, { closed: true }));
  g.add(limb([-0.5, 0.63, -0.18], [-0.62, 0.3, -0.17], 0.005, M.black));
  g.add(limb([-0.68, 0.59, -0.18], [-0.52, 0.3, -0.17], 0.005, M.black));

  /* Delivery box: hollow, with a hinged lid */
  const BX = -0.67;
  const BY = 0.875;
  const S = 0.46;
  const T = 0.025;
  g.add(box(0.5, 0.02, 0.34, M.black, BX, BY - 0.012, 0)); // carrier plate
  g.add(box(S, T, S, M.accent, BX, BY + T / 2, 0));
  for (const s of [-1, 1]) {
    g.add(box(S, 0.42, T, M.accent, BX, BY + 0.21, s * (S / 2 - T / 2), 0.008));
    g.add(box(T, 0.42, S, M.accent, BX + s * (S / 2 - T / 2), BY + 0.21, 0, 0.008));
    g.add(wordmark(0.34, s > 0 ? '+z' : '-z', BX, BY + 0.22, s * (S / 2 + 0.002)));
    g.add(box(S - 0.06, 0.03, 0.004, M.tapeWhite, BX, BY + 0.06, s * (S / 2 + 0.002)));
  }
  g.add(wordmark(0.34, '-x', BX - S / 2 - 0.002, BY + 0.22, 0));
  g.add(box(S - 2 * T, 0.004, S - 2 * T, M.trim, BX, BY + T + 0.002, 0));
  const lid = new THREE.Group();
  lid.position.set(BX - S / 2, BY + 0.42, 0);
  lid.userData.dynamic = true;
  lid.add(box(S + 0.02, 0.035, S + 0.02, M.accent, S / 2, 0.018, 0, 0.012));
  lid.add(box(0.03, 0.03, 0.12, M.black, S + 0.01, 0.01, 0, 0.008));
  bake(lid);
  g.add(lid);

  const load = new THREE.Group();
  g.add(load);
  place(cargo, load, carton(0.2, 0.16, 0.26), BX - 0.09, BY + T, -0.06);
  place(cargo, load, carton(0.18, 0.2, 0.2), BX + 0.1, BY + T, 0.08, 0.1);
  place(cargo, load, carton(0.2, 0.1, 0.24), BX - 0.09, BY + T + 0.165, -0.05, 0.15);

  addWheels(g, wheels, [
    [FA, 0.0001, { r: R, w: 0.075, rimR: 0.228, style: 'moto' }],
    [RA, 0.0002, { r: R, w: 0.085, rimR: 0.228, style: 'moto' }],
  ]);
  g.add(contactShadow(2.6, 1.5));
  bake(g);

  return {
    group: g, wheels, flares, cargo,
    setBay: (t) => { lid.rotation.z = t * 1.9; },
    size: { length: 2.0, width: 0.74, height: 1.35 },
    bayYaw: 2.2,
  };
}
