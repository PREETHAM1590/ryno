import * as THREE from 'three';
import {
  M, box, cyl, limb, tube, sphere, steeringWheel, numberPlate, wordmark,
  hornTexture, texturePlane, flare, place, bake, contactShadow,
} from '../kit.js';
import { BRAND } from '../../brand.js';
import {
  P, hull, sweep, rrect, ellipseProfile, corrugated, headlamp, doorMirror, hex, wheelFour, addWheelsFour, cartonOne,
} from './parts-four.js';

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
  const tyre = { r: R, w: 0.2, rimR: 0.215, studs: 6, boltR: 0.105, nut: 0.014, flat: true, slots: 6 };

  /* Cab: lofted tilt cab with a curved face, wrapped screen and real openings */
  const k = (x, y0, ys, y1, yc, w0, ws, w1, rb = 0.07, rs = 0.3, r1 = 0.12) => ({ x, y0, ys, y1, yc, w0, ws, w1, rb, rs, r1 });
  const cab = hull({
    keys: [
      k(1.460, 0.64, 1.38, 2.22, 2.25, 0.8, 0.82, 0.74, 0.07, 0.3, 0.1),
      k(1.490, 0.64, 1.38, 2.26, 2.31, 0.9, 0.92, 0.84, 0.07, 0.3, 0.11),
      k(1.540, 0.64, 1.38, 2.28, 2.335, 0.94, 0.96, 0.88, 0.07, 0.3, 0.12),
      k(2.600, 0.64, 1.38, 2.285, 2.335, 0.94, 0.96, 0.89, 0.07, 0.3, 0.12),
      k(2.760, 0.64, 1.38, 2.25, 2.29, 0.94, 0.96, 0.9, 0.07, 0.3, 0.1),
      k(2.860, 0.64, 1.37, 2.1, 2.13, 0.94, 0.96, 0.915, 0.07, 0.3, 0.09),
      k(2.940, 0.64, 1.34, 1.78, 1.81, 0.945, 0.962, 0.93, 0.07, 0.25, 0.08),
      k(3.000, 0.64, 1.28, 1.5, 1.52, 0.945, 0.962, 0.945, 0.07, 0.2, 0.06),
      k(3.030, 0.64, 1.24, 1.42, 1.43, 0.93, 0.95, 0.94, 0.07, 0.2, 0.06),
      k(3.048, 0.64, 1.22, 1.38, 1.385, 0.88, 0.9, 0.89, 0.06, 0.2, 0.06),
      k(3.058, 0.64, 1.2, 1.36, 1.365, 0.78, 0.8, 0.79, 0.06, 0.2, 0.06),
    ],
    dx: 0.03,
    cnt: { cd: 24, de: 28, bc: 20 },
    front: { bulge: 0.05 },
    windows: [
      { kind: 'side', poly: [[1.78, 1.47, 0.05], [2.86, 1.47, 0.05], [2.64, 2.15, 0.09], [1.78, 2.15, 0.09]] },
      { kind: 'top', poly: [[2.8, -0.8, 0.06], [2.8, 0.8, 0.06], [2.99, 0.86, 0.05], [2.99, -0.86, 0.05]] },
    ],
    holes: [(x, y, az) => az > 0.55 && (x - FA) ** 2 + (y - R) ** 2 < 0.5 ** 2],
  });
  g.add(cab.group);
  const front = cab.frontX;

  for (const s of [-1, 1]) {
    const rail = cab.edgePath(cab.anchors.D0 + 2, 1.55, 2.74, 12).map(([x, y, z]) => [x, y + 0.004, s * z]);
    g.add(tube(rail, 0.01, P.plastic, { radial: 6 }));
    g.add(cab.ribbon('side', [[1.7, 2.2], [1.7, 0.7]], P.seal, { width: 0.006, lift: 0.0012, sides: [s] }));
    g.add(cab.ribbon('side', [[2.94, 0.7], [2.94, 1.3], [2.9, 1.42]], P.seal, { width: 0.006, lift: 0.0012, sides: [s] }));
    g.add(cab.ribbon('side', [[1.7, 1.33], [2.94, 1.33]], P.seal, { width: 0.005, lift: 0.001, sides: [s] }));
    const hp = cab.sideAt(1.9, 1.2, s);
    g.add(box(0.16, 0.034, 0.03, P.plastic, hp.x, hp.y, hp.z + s * 0.013, 0.012));
    g.add(box(0.05, 0.04, 0.02, P.plastic, 1.76, 1.2, cab.sideAt(1.76, 1.2, s).z + s * 0.008, 0.008));
    const lock = cab.sideAt(1.9, 1.29, s);
    g.add(cyl(0.013, 0.01, M.chrome, lock.x + 0.18, lock.y, lock.z + s * 0.005, 'z', 12));
    // Grab handle on the front pillar, standing off on two brackets
    const g0 = cab.sideAt(2.88, 0.95, s);
    const g1 = cab.sideAt(2.88, 1.85, s);
    g.add(tube([[g0.x, g0.y, g0.z + s * 0.012], [g0.x, g0.y + 0.03, g0.z + s * 0.06], [g1.x, g1.y - 0.03, g1.z + s * 0.06], [g1.x, g1.y, g1.z + s * 0.012]], 0.014, P.plastic, { radial: 8 }));
    // Wheel arch: black lip and a plastic mudguard over the tyre
    const lip = [];
    const guard = [];
    for (let i = 0; i <= 30; i++) {
      const a = 0.4 + ((Math.PI - 0.8) * i) / 30;
      const x = FA + 0.512 * Math.cos(a);
      const y = R + 0.512 * Math.sin(a);
      lip.push([x, y, cab.sideAt(x, Math.max(0.67, y), s).z + s * 0.014]);
      guard.push([FA + 0.455 * Math.cos(a), R + 0.455 * Math.sin(a), s * 0.83]);
    }
    g.add(sweep(ellipseProfile(0.03, 0.015, 10), lip, P.plastic, { up: [0, 0, 1] }));
    g.add(sweep(rrect(0.016, 0.34, 0.006, 2), guard, P.plastic, { up: [0, 0, 1] }));
    // Cab steps
    for (const [y, zo] of [[0.34, 0.07], [0.62, 0.0]]) {
      g.add(box(0.5, 0.03, 0.2, P.plastic, 2.5, y, s * (0.96 + zo + 0.04), 0.01));
      for (let i = 0; i < 4; i++) g.add(box(0.012, 0.004, 0.17, P.dark, 2.34 + i * 0.1, y + 0.016, s * (1.0 + zo + 0.04)));
      g.add(box(0.04, y, 0.03, M.chassis, 2.3, y / 2, s * 0.9));
    }
    // Mirror on twin arms off the door frame
    const m = cab.sideAt(2.8, 2.02, s);
    const mir = doorMirror(s, { reach: 0.3, w: 0.2, h: 0.4, drop: 0.2 });
    mir.position.set(m.x, m.y, m.z);
    g.add(mir);
    // Side repeater and door wordmark
    const rep = cab.sideAt(2.95, 0.85, s);
    g.add(box(0.07, 0.03, 0.016, P.amberLens, rep.x, rep.y, rep.z + s * 0.004, 0.006));
    g.add(wordmark(0.72, s > 0 ? '+z' : '-z', 2.28, 0.98, cab.sideAt(2.28, 0.98, s).z + s * 0.004));
  }

  // Windscreen cowl, wipers, visor, roof markers
  g.add(cab.ribbon('top', [[2.995, -0.9], [2.995, 0.9]], P.plastic, { width: 0.05, lift: 0.004 }));
  for (const [zb, zt] of [[-0.62, -0.06], [0.02, 0.58]]) {
    const a = cab.topAt(2.975, zb);
    const b = cab.topAt(2.84, zt);
    g.add(tube([[a.x, a.y + 0.012, a.z], [(a.x + b.x) / 2, (a.y + b.y) / 2 + 0.016, (a.z + b.z) / 2], [b.x, b.y + 0.016, b.z]], 0.007, P.plastic, { radial: 5 }));
  }
  const visorPath = Array.from({ length: 21 }, (_, i) => {
    const z = -0.97 + (1.94 * i) / 20;
    return [0.07 * (1 - (z / 0.97) ** 2) * 0.6, 0, z];
  });
  const visor = sweep(rrect(0.34, 0.016, 0.007, 2), visorPath, M.accent, { up: [0, 1, 0] });
  visor.position.set(2.99, 2.19, 0);
  visor.rotation.z = -0.4;
  g.add(visor);
  for (const z of [-0.6, -0.3, 0, 0.3, 0.6]) {
    const p = cab.topAt(2.7, z);
    g.add(box(0.05, 0.028, 0.09, P.amberLens, p.x, p.y + 0.012, p.z, 0.01));
  }

  /* Interior seen through the glass */
  g.add(box(1.5, 0.04, 1.74, M.trim, 2.25, 1.02, 0)); // floor
  g.add(box(0.34, 0.3, 1.74, P.plastic, 2.78, 1.33, 0, 0.07)); // dashboard
  g.add(box(0.5, 0.14, 0.5, M.seat, 2.12, 1.26, 0.52, 0.05));
  g.add(box(0.5, 0.14, 0.9, M.seat, 2.12, 1.26, -0.34, 0.05));
  for (const [z, w] of [[0.52, 0.5], [-0.34, 0.9]]) {
    const back = box(0.12, 0.62, w, M.seat, 1.84, 1.62, z, 0.05);
    back.rotation.z = 0.1;
    g.add(back);
  }
  g.add(box(0.09, 0.18, 0.26, M.seat, 1.79, 2.02, 0.52, 0.03));
  g.add(box(0.03, 0.9, 1.7, M.seat, 1.52, 1.7, 0, 0.01)); // rear trim panel
  g.add(box(1.2, 0.02, 1.7, M.trim, 2.1, 2.22, 0, 0.01)); // headliner
  for (const s of [-1, 1]) g.add(box(1.0, 0.7, 0.02, M.seat, 2.25, 1.1, s * 0.92, 0.01)); // door cards
  g.add(steeringWheel(0.21, [2.7, 1.3, 0.52], [2.5, 1.52, 0.52]));

  /* Front end: curved face, grille, twin-lamp clusters, stepped bumper */
  const fz = 0.66;
  const bx = (z) => 3.0 - 0.17 * (Math.abs(z) / 1.0) ** 3;
  const bumper = Array.from({ length: 29 }, (_, i) => {
    const z = -1.0 + (2.0 * i) / 28;
    return [bx(z), 0.56, z];
  });
  g.add(sweep(rrect(0.2, 0.26, 0.07, 5), bumper, P.plastic, { up: [0, 1, 0] }));
  g.add(box(0.12, 0.2, 0.74, M.chassis, bx(0) + 0.1, 0.74, 0, 0.03)); // upper step above the plate
  g.add(box(0.012, 0.035, 1.5, M.tapeWhite, bx(0) + 0.103, 0.47, 0));
  g.add(numberPlate('KA 51 AB 2049', '+x', bx(0) + 0.162, 0.74, 0, { w: 0.5 }));
  for (const s of [-1, 1]) {
    const lz = s * fz;
    const lamp = headlamp({ w: 0.52, h: 0.24, d: 0.12, amberSide: s, twin: true });
    lamp.position.set(front(lz, 1.0) + 0.005, 1.0, lz);
    lamp.rotation.y = -s * 0.22;
    g.add(lamp);
    g.add(flare(flares, front(lz, 1.0) + 0.08, 1.0, lz, 1.0));
    // Fog lamp in the bumper corner
    const gz = s * 0.78;
    g.add(cyl(0.065, 0.03, P.dark, bx(gz) + 0.1, 0.52, gz, 'x', 20));
    g.add(cyl(0.04, 0.014, M.lens, bx(gz) + 0.108, 0.52, gz, 'x', 16));
    g.add(sphere(0.016, P.bulb, bx(gz) + 0.116, 0.52, gz));
    g.add(box(0.03, 0.05, 0.14, P.amberLens, bx(s * 0.95) + 0.07, 0.62, s * 0.95, 0.012)); // bumper marker
    g.add(box(0.1, 0.16, 0.03, P.plastic, bx(s * 0.35) + 0.15, 0.56, s * 0.35, 0.01)); // tow eye cover
  }
  const gx = front(0, 1.08);
  g.add(box(0.04, 0.56, 0.84, P.plastic, gx + 0.004, 1.07, 0, 0.02)); // grille surround
  for (let i = 0; i < 7; i++) g.add(box(0.026, 0.034, 0.74, M.paint, gx + 0.026, 0.86 + i * 0.065, 0, 0.01)); // slats
  g.add(box(0.02, 0.5, 0.05, P.dark, gx + 0.018, 1.07, 0, 0.004)); // centre divider shadow
  g.add(cyl(0.062, 0.02, M.chrome, gx + 0.04, 1.37, 0, 'x', 24)); // badge
  g.add(cyl(0.044, 0.024, M.accent, gx + 0.045, 1.37, 0, 'x', 24));
  g.add(box(0.01, 0.01, 1.84, P.seal, front(0, 0.66) + 0.003, 0.665, 0, 0.003)); // cab skirt seam
  g.add(box(0.02, 0.012, 0.86, M.chrome, gx + 0.034, 1.325, 0, 0.006));

  /* Chassis and running gear */
  for (const s of [-1, 1]) {
    g.add(box(5.9, 0.17, 0.07, M.chassis, -0.06, 0.74, s * 0.4));
    g.add(box(5.9, 0.014, 0.12, M.chassis, -0.06, 0.8, s * 0.4));
    g.add(box(5.9, 0.014, 0.12, M.chassis, -0.06, 0.66, s * 0.4));
    // Leaf springs with eyes and axle clamps
    for (const [x0, len, sag, y0, zz] of [[RA, 1.4, 0.07, R + 0.12, 0.5], [RA, 1.1, 0.055, R + 0.1, 0.5], [RA, 0.8, 0.04, R + 0.08, 0.5], [RA, 0.5, 0.025, R + 0.06, 0.5], [FA, 1.2, 0.05, R + 0.1, 0.45], [FA, 0.9, 0.04, R + 0.085, 0.45]]) {
      const pts = Array.from({ length: 15 }, (_, i) => {
        const t = -1 + (2 * i) / 14;
        return [x0 + t * (len / 2), y0 + sag * (1 - t * t), s * zz];
      });
      g.add(sweep(rrect(0.08, 0.016, 0.005, 2), pts, M.chassis, { up: [0, 0, 1] }));
    }
    for (const x of [RA, FA]) {
      g.add(box(0.2, 0.08, 0.1, M.chassis, x, R + 0.2, s * (x === RA ? 0.5 : 0.45), 0.01));
      for (const dx of [-0.07, 0.07]) g.add(cyl(0.01, 0.2, M.steel, x + dx, R + 0.12, s * (x === RA ? 0.5 : 0.45), 'y', 6));
    }
    for (const [x, zz] of [[RA - 0.7, 0.5], [RA + 0.7, 0.5], [FA - 0.6, 0.45], [FA + 0.6, 0.45]]) g.add(cyl(0.02, 0.1, M.chassis, x, R + 0.15, s * zz, 'z', 10));
    g.add(box(0.014, 0.44, 0.5, M.flap, RA - 0.55, 0.46, s * 0.72)); // rear mud flaps
    g.add(box(0.014, 0.34, 0.28, M.flap, FA - 0.58, 0.42, s * 0.86));
    // Side underrun guards between the axles: two tubes on standoffs
    for (const y of [0.5, 0.68]) g.add(cyl(0.026, 2.2, M.steel, 0.42, y, s * 1.0, 'x', 12));
    for (const x of [-0.55, 0.42, 1.39]) {
      g.add(box(0.045, 0.34, 0.04, M.chassis, x, 0.62, s * 0.975));
      g.add(box(0.04, 0.04, 0.12, M.chassis, x, 0.74, s * 0.93));
    }
    // Rear mudguard arch over the dual wheels
    const arc = Array.from({ length: 22 }, (_, i) => {
      const a = 0.25 + ((Math.PI - 0.5) * i) / 21;
      return [RA + 0.52 * Math.cos(a), R + 0.52 * Math.sin(a), s * 0.74];
    });
    g.add(sweep(rrect(0.014, 0.5, 0.005, 2), arc, P.plastic, { up: [0, 0, 1] }));
  }
  for (const x of [-2.8, -2.0, -0.6, 0.5, 1.4]) g.add(box(0.08, 0.12, 0.8, M.chassis, x, 0.74, 0));
  g.add(cyl(0.06, 1.72, M.chassis, RA, R, 0, 'z', 14)); // rear axle
  g.add(sphere(0.19, M.chassis, RA, R, 0, [1, 1, 0.85])); // differential
  g.add(box(0.09, 0.09, 1.6, M.chassis, FA, R, 0)); // front beam axle
  g.add(cyl(0.04, 2.6, M.chassis, 0.1, 0.5, 0, 'x', 12)); // prop shaft
  g.add(cyl(0.07, 0.5, M.chassis, 1.6, 0.52, 0, 'x', 14)); // gearbox
  // Fuel tank with straps and filler
  g.add(box(0.8, 0.36, 0.42, P.alu, 0.5, 0.5, 0.74, 0.07));
  for (const x of [0.28, 0.72]) g.add(box(0.035, 0.4, 0.45, M.chassis, x, 0.5, 0.74, 0.012));
  g.add(cyl(0.045, 0.05, M.black, 0.5, 0.7, 0.86, 'y', 12));
  // Battery box, air tank, silencer
  g.add(box(0.46, 0.3, 0.3, P.plastic, 0.9, 0.5, -0.76, 0.03));
  g.add(box(0.46, 0.03, 0.32, M.chassis, 0.9, 0.665, -0.76, 0.01));
  g.add(cyl(0.1, 0.56, P.alu, 0.12, 0.5, -0.74, 'x', 20));
  for (const dx of [-0.3, 0.3]) g.add(sphere(0.1, P.alu, 0.12 + dx, 0.5, -0.74, [0.4, 1, 1]));
  for (const dx of [-0.12, 0.12]) g.add(box(0.03, 0.24, 0.026, M.chassis, 0.12 + dx, 0.5, -0.74));
  g.add(cyl(0.011, 0.07, M.steel, 0.12, 0.38, -0.74, 'y', 8)); // drain valve
  g.add(cyl(0.1, 0.62, M.chassis, 1.1, 0.42, -0.25, 'x', 18)); // silencer
  g.add(tube([[0.8, 0.42, -0.25], [0.2, 0.4, -0.3], [-0.4, 0.38, -0.5], [-0.7, 0.36, -0.9]], 0.035, M.chassis));
  g.add(box(1.0, 0.56, 1.3, M.trim, FA, 0.78, 0)); // closes the view through the arches
  // Spare wheel in a cradle under the rear
  const spare = new THREE.Group();
  spare.position.set(-2.25, 0.58, 0);
  spare.rotation.x = Math.PI / 2;
  spare.add(wheelFour(tyre));
  g.add(spare);
  for (const s of [-1, 1]) g.add(box(0.05, 0.06, 0.42, M.chassis, -2.25 + s * 0.4, 0.74, 0, 0.01));

  /* Container body: corrugated aluminium, open at the back so the doors and load are real */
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
  for (let x = X0 + 0.3; x < X1 - 0.2; x += 0.5) g.add(box(0.05, 0.08, BW - 0.06, M.chassis, x, FLOOR - 0.09, 0, 0.01));
  g.add(box(LEN, 0.05, BW, M.paint, CX, TOP - 0.025, 0, 0.02)); // roof
  for (let x = X0 + 0.4; x < X1 - 0.2; x += 0.5) g.add(box(0.05, 0.03, BW - 0.04, M.paint, x, TOP + 0.01, 0, 0.012)); // roof ribs
  g.add(box(0.04, H, BW, M.ply, X1 - 0.06, FLOOR + H / 2, 0)); // front lining
  const wall = corrugated({ length: BW - 0.2, height: H - 0.12, pitch: 0.11, depth: 0.014, mat: M.paint });
  wall.rotation.y = Math.PI / 2;
  wall.position.set(X1 - 0.04, FLOOR + 0.06, 0);
  g.add(wall);
  const sign = CX + 0.1;
  for (const s of [-1, 1]) {
    const side = corrugated({ length: LEN - 0.2, height: H - 0.14, pitch: 0.11, depth: 0.014, flip: s < 0, mat: M.paint });
    side.position.set(CX, FLOOR + 0.07, s * (BW / 2 - 0.02));
    g.add(side);
    g.add(box(LEN - 0.04, H - 0.06, 0.012, M.ply, CX, FLOOR + H / 2, s * (BW / 2 - 0.045))); // inner lining
    g.add(box(LEN + 0.02, 0.1, 0.07, M.paint, CX, TOP - 0.06, s * (BW / 2 - 0.005), 0.025)); // top rail
    g.add(box(LEN + 0.02, 0.11, 0.07, M.chassis, CX, FLOOR - 0.03, s * (BW / 2 - 0.005), 0.02)); // base rail
    for (let x = X0 + 0.5; x < X1 - 0.3; x += 0.74) {
      if (Math.abs(x - sign) < 1.55) continue;
      g.add(box(0.08, H - 0.12, 0.05, M.paint, x, FLOOR + H / 2, s * (BW / 2 + 0.003), 0.02)); // pressed posts
    }
    // Flat sign panel over the flutes, then the livery on it
    g.add(box(3.0, 0.9, 0.014, M.paint, sign, FLOOR + H * 0.56, s * (BW / 2 + 0.002), 0.012));
    g.add(wordmark(2.7, s > 0 ? '+z' : '-z', sign, FLOOR + H * 0.56, s * (BW / 2 + 0.012), { strap: `Goods moved right  ·  ${BRAND.domain}` }));
    g.add(box(LEN, 0.05, 0.004, M.tapeYellow, CX, FLOOR + 0.08, s * (BW / 2 + 0.026)));
    g.add(box(LEN, 0.02, 0.004, M.tapeWhite, CX, FLOOR + 0.12, s * (BW / 2 + 0.026)));
    g.add(box(0.05, 0.04, 0.03, P.amberLens, CX, FLOOR - 0.03, s * (BW / 2 + 0.03), 0.01)); // side marker
    for (const x of [X0 + 0.06, X1 - 0.06]) {
      for (const [y, ht] of [[FLOOR - 0.02, 0.14], [TOP - 0.06, 0.14]]) g.add(box(0.14, ht, 0.12, P.galv, x, y, s * (BW / 2 - 0.02), 0.025)); // corner castings
      g.add(box(0.1, H + 0.04, 0.1, M.paint, x, FLOOR + H / 2, s * (BW / 2 - 0.035), 0.03)); // corner posts
    }
  }
  g.add(box(0.08, 0.1, BW, M.paint, X0 + 0.04, TOP - 0.05, 0, 0.02)); // rear header
  g.add(box(0.08, 0.11, BW, M.chassis, X0 + 0.04, FLOOR - 0.03, 0, 0.02)); // rear sill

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
    door.add(box(0.036, h, w, M.paint, 0, h / 2, zc, 0.012));
    for (const y of [0.04, h - 0.04]) door.add(box(0.05, 0.07, w, M.paint, 0, y, zc, 0.015));
    door.add(box(0.05, h, 0.06, M.paint, 0, h / 2, -s * (w - 0.03), 0.015));
    door.add(box(0.05, h, 0.05, M.paint, 0, h / 2, -s * 0.025, 0.015));
    // Perimeter seal on the inside face
    door.add(box(0.008, h - 0.02, 0.014, P.seal, 0.022, h / 2, -s * (w - 0.04)));
    door.add(box(0.008, 0.014, w - 0.1, P.seal, 0.022, h - 0.02, zc));
    for (const dz of [0.26, 0.66]) {
      door.add(cyl(0.014, h - 0.06, M.steel, -0.034, h / 2, -s * dz, 'y', 8)); // lock rods
      door.add(box(0.03, 0.05, 0.05, M.steel, -0.03, 0.05, -s * dz, 0.006));
      door.add(box(0.03, 0.05, 0.05, M.steel, -0.03, h - 0.05, -s * dz, 0.006));
      door.add(box(0.02, 0.03, 0.2, M.steel, -0.05, 0.62, -s * (dz + 0.08), 0.008));
      door.add(box(0.034, 0.06, 0.03, P.galv, -0.034, h / 2 + 0.2, -s * dz)); // rod guides
      door.add(box(0.034, 0.06, 0.03, P.galv, -0.034, h / 2 - 0.4, -s * dz));
    }
    for (const y of [0.25, h / 2, h - 0.25]) {
      door.add(cyl(0.024, 0.14, M.chassis, -0.02, y, -s * 0.02, 'y', 12)); // hinge barrels
      door.add(box(0.012, 0.1, 0.18, M.chassis, -0.04, y, -s * 0.1, 0.004)); // hinge straps
    }
    const half = horn.clone();
    half.repeat.set(0.5, 1);
    half.offset.set(s < 0 ? 0 : 0.5, 0);
    half.needsUpdate = true;
    door.add(texturePlane(w - 0.04, (w - 0.04) / 1.0, half, '-x', -0.021, h * 0.56, zc));
    door.add(box(0.004, 0.05, w - 0.04, M.tapeRed, -0.021, 0.12, zc));
    g.add(door);
    doors.push({ door, s });
  }

  // Rear lighting bar, plate and underrun guard
  g.add(box(0.08, 0.14, BW - 0.1, M.chassis, X0 + 0.03, 0.8, 0, 0.02));
  for (const s of [-1, 1]) {
    g.add(box(0.05, 0.12, 0.17, P.redLens, X0 - 0.02, 0.8, s * 0.86, 0.015));
    g.add(box(0.05, 0.12, 0.1, P.amberLens, X0 - 0.02, 0.8, s * 0.71, 0.015));
    g.add(box(0.05, 0.12, 0.08, M.lens, X0 - 0.02, 0.8, s * 0.6, 0.015));
    g.add(box(0.05, 0.4, 0.06, M.chassis, X0 + 0.05, 0.58, s * 0.42, 0.01));
    g.add(box(0.046, 0.05, 0.05, M.tail, X0 + 0.02, TOP - 0.045, s * 0.92, 0.01)); // top markers
    g.add(box(0.05, 0.12, 0.1, M.tail, X0 - 0.01, 0.8, s * 0.86)); // bright body for night mode
  }
  g.add(box(0.07, 0.1, BW - 0.12, M.chevron, X0 + 0.03, 0.46, 0, 0.012));
  g.add(numberPlate('KA 51 AB 2049', '-x', X0 - 0.014, 0.8, 0, { w: 0.5 }));

  /* Load: cartons stacked from the cab end backwards, two high */
  const load = new THREE.Group();
  g.add(load);
  const ROWS = 7;
  for (let row = 0; row < ROWS; row++) {
    for (let lvl = 0; lvl < 2; lvl++) {
      for (let col = 0; col < 3; col++) {
        const jitter = ((row * 7 + col * 3 + lvl * 5) % 5) * 0.012 - 0.024;
        place(cargo, load, cartonOne(0.56, 0.5, 0.6), X1 - 0.38 - row * 0.6 + jitter, FLOOR + lvl * 0.505, -0.64 + col * 0.64, jitter);
      }
    }
  }

  addWheelsFour(g, wheels, [
    [FA, 0.83, tyre], [FA, -0.83, tyre],
    [RA, 0.86, { ...tyre, hub: 'in' }], [RA, -0.86, { ...tyre, hub: 'in' }],
    [RA, 0.63, { ...tyre, hub: 'plain' }], [RA, -0.63, { ...tyre, hub: 'plain' }],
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
