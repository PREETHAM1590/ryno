import * as THREE from 'three';
import {
  M, box, cyl, limb, tube, sphere, shell, arch, wheel, addWheels, steeringWheel, numberPlate, wordmark,
  hornTexture, texturePlane, flare, carton, place, bake, contactShadow,
} from '../kit.js';
import { BRAND } from '../../brand.js';

// Light commercial truck in the 407 / Pro 2049 class: forward-control cab, twin rear wheels
// and a 14 ft closed container carrying about 3.5 tonnes.
export function buildTruck() {
  const g = new THREE.Group();
  const wheels = [];
  const flares = [];
  const cargo = [];
  const CAB = 1.92;
  const FA = 2.15;
  const RA = -1.25;
  const R = 0.395;
  const tyre = { r: R, w: 0.2, rimR: 0.215 };

  /* Chassis and running gear */
  for (const s of [-1, 1]) {
    g.add(box(5.9, 0.17, 0.07, M.chassis, -0.06, 0.74, s * 0.4));
    for (const [len, y] of [[1.3, R + 0.16], [1.05, R + 0.13], [0.8, R + 0.1], [0.5, R + 0.07]]) {
      g.add(box(len, 0.026, 0.075, M.chassis, RA, y, s * 0.48));
    }
    for (const [len, y] of [[1.1, R + 0.12], [0.8, R + 0.09]]) g.add(box(len, 0.026, 0.07, M.chassis, FA, y, s * 0.42));
    g.add(box(0.014, 0.44, 0.5, M.flap, RA - 0.52, 0.46, s * 0.7));
    g.add(box(0.014, 0.34, 0.26, M.flap, FA - 0.5, 0.42, s * 0.84));
    // Side underrun guards between the axles
    for (const y of [0.5, 0.68]) g.add(box(2.2, 0.07, 0.03, M.steel, 0.42, y, s * 1.0, 0.01));
    for (const x of [-0.55, 0.42, 1.39]) g.add(box(0.045, 0.34, 0.04, M.chassis, x, 0.62, s * 0.975));
  }
  for (const x of [-2.8, -2.0, -0.6, 0.5, 1.4]) g.add(box(0.08, 0.12, 0.8, M.chassis, x, 0.74, 0));
  g.add(cyl(0.06, 1.72, M.chassis, RA, R, 0, 'z', 14));
  g.add(sphere(0.19, M.chassis, RA, R, 0, [1, 1, 0.85]));
  g.add(box(0.09, 0.09, 1.6, M.chassis, FA, R, 0));
  g.add(cyl(0.04, 2.6, M.chassis, 0.1, 0.5, 0, 'x', 12));
  g.add(box(0.8, 0.36, 0.42, M.steel, 0.5, 0.5, 0.74, 0.1)); // fuel tank
  for (const x of [0.28, 0.72]) g.add(box(0.035, 0.38, 0.44, M.chassis, x, 0.5, 0.74, 0.01));
  g.add(cyl(0.04, 0.05, M.black, 0.5, 0.7, 0.86, 'y', 12));
  g.add(box(0.46, 0.3, 0.3, M.black, 0.9, 0.5, -0.76, 0.03)); // battery box
  g.add(cyl(0.1, 0.56, M.chassis, 0.12, 0.5, -0.74, 'x', 16)); // air tank
  g.add(cyl(0.09, 0.6, M.chassis, 1.1, 0.42, -0.25, 'x', 16)); // silencer
  g.add(tube([[0.8, 0.42, -0.25], [0.2, 0.4, -0.3], [-0.4, 0.38, -0.5], [-0.7, 0.36, -0.9]], 0.035, M.chassis));
  g.add(box(1.0, 0.56, 1.3, M.trim, FA, 0.78, 0)); // closes the view through the arches
  const spare = new THREE.Group();
  spare.position.set(-2.25, 0.58, 0);
  spare.rotation.x = Math.PI / 2;
  spare.add(wheel(tyre));
  g.add(spare);

  /* Cab */
  const cab = shell({
    width: CAB,
    t: 0.07,
    bevel: 0.035,
    pillar: 0.1,
    sill: 0.05,
    header: 0.07,
    corners: [
      [1.46, 0.62],
      ...arch(FA, R, 0.52, 0.62),
      [2.92, 0.62],
      [3.02, 0.7, 0.05],
      [3.04, 1.36, 0.06],
      [3.0, 1.44, 0.03, 'screen'],
      [2.78, 2.22, 0.12],
      [1.46, 2.3, 0.07],
    ],
    holes: [[[1.72, 1.46], [2.88, 1.46], [2.7, 2.12], [1.72, 2.12]]],
    holeRadius: 0.06,
  });
  g.add(cab);
  const Z = CAB / 2;

  g.add(box(1.5, 0.04, 1.74, M.trim, 2.25, 1.02, 0)); // floor
  g.add(box(0.34, 0.3, 1.74, M.black, 2.78, 1.33, 0, 0.07)); // dashboard
  g.add(box(0.5, 0.14, 0.5, M.seat, 2.12, 1.26, 0.52, 0.05));
  g.add(box(0.5, 0.14, 0.9, M.seat, 2.12, 1.26, -0.34, 0.05));
  for (const [z, w] of [[0.52, 0.5], [-0.34, 0.9]]) {
    const back = box(0.12, 0.62, w, M.seat, 1.84, 1.62, z, 0.05);
    back.rotation.z = 0.1;
    g.add(back);
  }
  g.add(box(0.09, 0.18, 0.26, M.seat, 1.79, 2.02, 0.52, 0.03));
  g.add(steeringWheel(0.21, [2.7, 1.3, 0.52], [2.5, 1.52, 0.52]));

  // Front end
  g.add(box(0.18, 0.3, CAB + 0.06, M.chassis, 3.0, 0.62, 0, 0.05)); // steel bumper
  g.add(box(0.004, 0.05, CAB - 0.2, M.tapeWhite, 3.092, 0.7, 0));
  g.add(numberPlate('KA 51 AB 2049', '+x', 3.094, 0.59, 0, { w: 0.5 }));
  g.add(box(0.03, 0.42, 1.0, M.black, 3.045, 1.06, 0, 0.012)); // grille panel
  for (const y of [0.92, 1.01, 1.1, 1.19]) g.add(box(0.014, 0.035, 0.92, M.paint, 3.062, y, 0, 0.006));
  g.add(box(0.012, 0.03, 1.0, M.chrome, 3.063, 1.275, 0));
  for (const s of [-1, 1]) {
    g.add(box(0.05, 0.22, 0.36, M.chrome, 3.03, 0.95, s * 0.7, 0.04));
    g.add(box(0.03, 0.19, 0.33, M.lens, 3.052, 0.95, s * 0.7, 0.035));
    g.add(flare(flares, 3.12, 0.95, s * 0.7, 1.0));
    g.add(box(0.035, 0.2, 0.07, M.amber, 3.045, 0.95, s * 0.92, 0.012));
    g.add(box(0.03, 0.06, 0.12, M.lens, 3.085, 0.56, s * 0.72, 0.01)); // fog lamp
    g.add(limb([3.0, 1.475, s * 0.42 - 0.08], [2.9, 1.84, s * 0.42 + 0.16], 0.009, M.black)); // wiper
    // Mirror arm: a hoop off the door frame carrying a tall mirror
    g.add(tube([[2.86, 1.5, s * Z], [2.98, 1.56, s * (Z + 0.2)], [2.98, 2.02, s * (Z + 0.2)], [2.84, 2.1, s * Z]], 0.014, M.black));
    g.add(box(0.05, 0.36, 0.18, M.black, 2.975, 1.8, s * (Z + 0.25), 0.03));
    g.add(box(0.004, 0.32, 0.15, M.chrome, 2.947, 1.8, s * (Z + 0.25)));
    g.add(box(0.14, 0.035, 0.02, M.black, 1.84, 1.34, s * (Z + 0.008), 0.008)); // door handle
    g.add(box(0.008, 1.5, 0.004, M.trim, 1.66, 1.46, s * (Z + 0.001))); // shut lines
    g.add(box(0.008, 0.52, 0.004, M.trim, 2.93, 1.18, s * (Z + 0.001)));
    g.add(box(1.14, 0.008, 0.004, M.trim, 2.24, 2.2, s * (Z + 0.001)));
    g.add(box(0.03, 0.66, 0.03, M.black, 2.5, 1.79, s * (Z - 0.035))); // quarter-light bar
    g.add(box(0.46, 0.03, 0.2, M.chassis, 2.84, 0.5, s * (Z - 0.06))); // cab step
    g.add(wordmark(0.72, s > 0 ? '+z' : '-z', 2.2, 1.24, s * (Z + 0.003)));
    g.add(box(0.03, 0.05, 0.03, M.amber, 2.4, 2.262, s * 0.7, 0.01)); // roof marker lamps
  }
  g.add(box(0.03, 0.05, 0.03, M.amber, 2.4, 2.262, 0, 0.01));
  // Exterior sun visor over the windscreen
  const visor = box(0.34, 0.025, CAB - 0.1, M.accent, 2.9, 2.22, 0, 0.01);
  visor.rotation.z = -0.32;
  g.add(visor);

  /* Container body: open at the back so the doors and load are real */
  const X0 = -2.98;
  const X1 = 1.32;
  const LEN = X1 - X0;
  const CX = (X0 + X1) / 2;
  const BW = 2.06;
  const FLOOR = 0.96;
  const TOP = 2.96;
  const H = TOP - FLOOR;
  for (const s of [-1, 1]) g.add(box(LEN - 0.1, 0.1, 0.08, M.chassis, CX, 0.875, s * 0.4)); // subframe
  g.add(box(LEN, 0.05, BW, M.ply, CX, FLOOR - 0.025, 0));
  g.add(box(LEN, 0.04, BW, M.paint, CX, TOP - 0.02, 0));
  g.add(box(0.04, H, BW, M.paint, X1 - 0.02, FLOOR + H / 2, 0));
  for (const s of [-1, 1]) {
    g.add(box(LEN, H, 0.03, M.paint, CX, FLOOR + H / 2, s * (BW / 2 - 0.015)));
    // Pressed vertical ribs
    for (let x = X0 + 0.62; x < X1 - 0.3; x += 0.612) g.add(box(0.06, H - 0.16, 0.024, M.paint, x, FLOOR + H / 2, s * (BW / 2 + 0.01)));
    g.add(box(LEN + 0.02, 0.09, 0.05, M.paint, CX, TOP - 0.045, s * (BW / 2 - 0.005)));
    g.add(box(LEN + 0.02, 0.1, 0.05, M.chassis, CX, FLOOR - 0.03, s * (BW / 2 - 0.005)));
    g.add(box(LEN, 0.05, 0.004, M.tapeYellow, CX, FLOOR + 0.06, s * (BW / 2 + 0.024)));
    g.add(box(0.09, H + 0.04, 0.09, M.paint, X0 + 0.045, FLOOR + H / 2, s * (BW / 2 - 0.03)));
    g.add(box(0.09, H + 0.04, 0.09, M.paint, X1 - 0.045, FLOOR + H / 2, s * (BW / 2 - 0.03)));
    g.add(wordmark(2.7, s > 0 ? '+z' : '-z', CX + 0.1, FLOOR + H * 0.56, s * (BW / 2 + 0.024), { strap: `Goods moved right  ·  ${BRAND.domain}` }));
    g.add(box(0.04, 0.05, 0.03, M.amber, CX, FLOOR - 0.03, s * (BW / 2 + 0.025), 0.01)); // side marker
  }
  g.add(box(0.07, 0.09, BW, M.paint, X0 + 0.035, TOP - 0.045, 0)); // rear header
  g.add(box(0.07, 0.1, BW, M.chassis, X0 + 0.035, FLOOR - 0.03, 0)); // rear sill

  // Back doors on corner hinges
  const horn = hornTexture();
  const doors = [];
  for (const s of [-1, 1]) {
    const door = new THREE.Group();
    door.position.set(X0 - 0.012, FLOOR + 0.02, s * (BW / 2 - 0.05));
    door.userData.dynamic = true;
    const w = BW / 2 - 0.055;
    const h = H - 0.14;
    const zc = -s * (w / 2);
    door.add(box(0.035, h, w, M.paint, 0, h / 2, zc));
    for (const y of [0.04, h - 0.04]) door.add(box(0.045, 0.06, w, M.paint, 0, y, zc));
    for (const dz of [0.26, 0.66]) {
      door.add(cyl(0.014, h - 0.06, M.steel, -0.034, h / 2, -s * dz, 'y', 8)); // lock rods
      door.add(box(0.03, 0.05, 0.05, M.steel, -0.03, 0.05, -s * dz));
      door.add(box(0.03, 0.05, 0.05, M.steel, -0.03, h - 0.05, -s * dz));
      door.add(box(0.02, 0.03, 0.2, M.steel, -0.05, 0.62, -s * (dz + 0.08)));
    }
    for (const y of [0.25, h / 2, h - 0.25]) door.add(box(0.03, 0.1, 0.1, M.chassis, -0.022, y, -s * 0.03)); // hinges
    const half = horn.clone();
    half.repeat.set(0.5, 1);
    half.offset.set(s < 0 ? 0 : 0.5, 0);
    half.needsUpdate = true;
    door.add(texturePlane(w - 0.04, (w - 0.04) / 1.0, half, '-x', -0.019, h * 0.56, zc));
    door.add(box(0.004, 0.05, w - 0.04, M.tapeRed, -0.019, 0.12, zc));
    g.add(door);
    doors.push({ door, s });
  }

  // Rear lighting bar, plate and underrun guard
  g.add(box(0.08, 0.14, BW - 0.1, M.chassis, X0 + 0.03, 0.8, 0));
  for (const s of [-1, 1]) {
    g.add(box(0.04, 0.11, 0.16, M.tail, X0 - 0.02, 0.8, s * 0.86, 0.012));
    g.add(box(0.04, 0.11, 0.1, M.amber, X0 - 0.02, 0.8, s * 0.71, 0.012));
    g.add(box(0.04, 0.11, 0.08, M.lens, X0 - 0.02, 0.8, s * 0.6, 0.012));
    g.add(box(0.05, 0.4, 0.06, M.chassis, X0 + 0.05, 0.58, s * 0.42));
    g.add(box(0.04, 0.05, 0.05, M.tail, X0 + 0.02, TOP - 0.045, s * 0.92, 0.01)); // top markers
  }
  g.add(box(0.07, 0.1, BW - 0.12, M.chevron, X0 + 0.03, 0.46, 0));
  g.add(numberPlate('KA 51 AB 2049', '-x', X0 - 0.014, 0.8, 0, { w: 0.5 }));

  /* Load: cartons stacked from the back doors forward */
  const load = new THREE.Group();
  g.add(load);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      for (let lvl = 0; lvl < 3 - (row === 0 ? 1 : 0); lvl++) {
        if (row === 0 && col === 1 && lvl === 1) continue;
        const jitter = ((row * 7 + col * 3 + lvl * 5) % 5) * 0.012 - 0.024;
        place(cargo, load, carton(0.56, 0.5, 0.6), X0 + 0.42 + row * 0.6 + jitter, FLOOR + lvl * 0.505, -0.64 + col * 0.64, jitter);
      }
    }
  }

  addWheels(g, wheels, [
    [FA, 0.83, tyre], [FA, -0.83, tyre],
    [RA, 0.86, { ...tyre, hub: 'in' }], [RA, -0.86, { ...tyre, hub: 'in' }],
    [RA, 0.63, { ...tyre, style: 'plain' }], [RA, -0.63, { ...tyre, style: 'plain' }],
  ]);
  g.add(contactShadow(8.2, 3.6));
  bake(g);

  return {
    group: g, wheels, flares, cargo,
    setBay: (t) => { for (const { door, s } of doors) door.rotation.y = s * t * 1.95; },
    size: { length: 6.1, width: 2.06, height: 2.96 },
    bayYaw: 2.62,
  };
}
