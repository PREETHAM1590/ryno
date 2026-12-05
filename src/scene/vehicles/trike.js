import * as THREE from 'three';
import {
  M, box, cyl, tube, sphere, mesh, numberPlate, wordmark, flare, carton, waterJar, place, bake, contactShadow,
} from '../kit.js';
import {
  L, loft, rod, spring, spin, surf, guard, steelWheel, ribbedPanel, surfaceAt, aim,
} from './parts-light.js';

// Cargo three-wheeler in the Bajaj Maxima C / Piaggio Ape Xtra mould: a bulbous cab with
// scooter-style handlebar steering, one front wheel and a 5.5 ft drop-side deck.
export function buildTrike() {
  const g = new THREE.Group();
  const wheels = [];
  const flares = [];
  const cargo = [];
  const FA = 1.28;
  const RA = -0.84;
  const R = 0.235;
  const FLOOR = 0.66;
  const DECK = 1.4;
  const SIDES = [-1, 1];
  const add = (...o) => o.forEach((m) => g.add(m));
  const Zc = (v) => new THREE.Vector3(0, 0, v);

  // Points hugging a lofted wall: ray in from the side, pushed out a hair.
  const onSurf = (obj, pts, side, off = 0.003) => pts
    .map(([x, y]) => surfaceAt(obj, [x, y, side * 2], [0, 0, -side]))
    .filter(Boolean)
    .map((h) => [h.point.x, h.point.y, h.point.z + side * off]);

  /* Chassis: rails, cross members, rear axle with differential, leaf springs, engine cover, exhaust */
  for (const s of SIDES) {
    add(
      box(2.55, 0.1, 0.06, M.chassis, -0.28, 0.55, s * 0.34, 0.012),
      box(0.12, 0.06, 0.1, M.chassis, 1.0, 0.5, s * 0.3, 0.01),
    );
    // Leaf spring packs
    for (let k = 0; k < 4; k++) {
      const half = 0.5 - k * 0.1;
      add(loft([-1, -0.5, 0, 0.5, 1].map((u) => ({
        x: RA + u * half, y: 0.318 + k * 0.011 + 0.05 * (1 - u * u) + k * 0.0 - 0.0, z: s * 0.5, w: 0.026, top: 0.0052, n: 6,
      })), M.chassis, { steps: 3, seg: 16 }));
    }
    add(
      rod([RA - 0.45, 0.4, s * 0.5], [RA - 0.36, 0.52, s * 0.4], 0.008, M.chassis),
      rod([RA + 0.45, 0.4, s * 0.5], [RA + 0.36, 0.52, s * 0.4], 0.008, M.chassis),
      box(0.05, 0.05, 0.07, M.chassis, RA, 0.31, s * 0.5, 0.008),
      rod([RA - 0.02, 0.4, s * 0.43], [RA - 0.02, 0.58, s * 0.43], 0.012, M.chrome), // damper
      spring([RA - 0.02, 0.43, s * 0.43], [RA - 0.02, 0.56, s * 0.43], 0.022, 0.0035, 6, M.black),
    );
  }
  add(
    cyl(0.032, 1.18, M.chassis, RA, R, 0, 'z'),
    spin([[0, -0.12], [0.07, -0.1], [0.115, -0.04], [0.12, 0.0], [0.115, 0.04], [0.07, 0.1], [0, 0.12]], L.alloy, RA, R, 0, 'x', 28),
    rod([RA + 0.1, R, 0], [-0.2, 0.42, 0], 0.025, M.chassis, 10), // propeller shaft
  );
  for (const x of [-1.5, -1.15, -0.5, -0.1]) add(box(0.06, 0.08, 0.7, M.chassis, x, 0.55, 0, 0.01));
  // Engine cover under the deck
  add(
    loft([
      { x: -0.52, y: 0.42, w: 0.3, top: 0.14, bot: 0.12, n: 3 },
      { x: -0.3, y: 0.42, w: 0.33, top: 0.16, bot: 0.14, n: 3 },
      { x: -0.05, y: 0.42, w: 0.31, top: 0.15, bot: 0.13, n: 3 },
      { x: 0.08, y: 0.43, w: 0.25, top: 0.12, bot: 0.1, n: 3 },
    ], M.black, { steps: 5 }),
    cyl(0.1, 0.03, M.engine, -0.28, 0.42, 0.345, 'z', 24),
  );
  for (let i = 0; i < 5; i++) add(box(0.22, 0.012, 0.005, L.castDark, -0.3, 0.37 + i * 0.03, 0.345));
  // Exhaust: silencer on the right, tailpipe curling out the back
  add(
    tube([[0.0, 0.4, 0.3], [-0.05, 0.3, 0.42], [-0.2, 0.3, 0.46]], 0.022, M.black, { radial: 10 }),
    loft([
      { x: -0.18, y: 0.3, z: 0.46, w: 0.05, top: 0.05, n: 2 },
      { x: -0.25, y: 0.3, z: 0.46, w: 0.075, top: 0.075, n: 2 },
      { x: -0.58, y: 0.3, z: 0.46, w: 0.077, top: 0.077, n: 2 },
      { x: -0.66, y: 0.3, z: 0.46, w: 0.05, top: 0.05, n: 2 },
    ], M.black, { steps: 4 }),
    loft([
      { x: -0.3, y: 0.3, z: 0.46, w: 0.081, top: 0.081, n: 2 },
      { x: -0.34, y: 0.3, z: 0.46, w: 0.085, top: 0.085, n: 2 },
      { x: -0.52, y: 0.3, z: 0.46, w: 0.085, top: 0.085, n: 2 },
      { x: -0.54, y: 0.3, z: 0.46, w: 0.081, top: 0.081, n: 2 },
    ], L.alloy, { steps: 3 }),
    tube([[-0.66, 0.3, 0.46], [-1.0, 0.28, 0.5], [-1.45, 0.27, 0.5], [-1.58, 0.3, 0.5]], 0.022, M.black, { radial: 10 }),
    cyl(0.03, 0.04, M.chrome, -1.585, 0.3, 0.5, 'x', 12),
  );

  /* Cab: open-topped tub, bulbous nose, curved screen, roof */
  const tub = loft([
    { x: 0.14, y: 0.62, w: 0.62, top: 0.34, bot: 0.18, th: 0.035, n: 3 },
    { x: 0.45, y: 0.62, w: 0.625, top: 0.32, bot: 0.18, th: 0.035, n: 3 },
    { x: 0.8, y: 0.62, w: 0.615, top: 0.3, bot: 0.18, th: 0.035, n: 3 },
    { x: 1.02, y: 0.62, w: 0.6, top: 0.29, bot: 0.18, th: 0.035, n: 3 },
  ], M.paint, { mode: 'tub', steps: 6, seg: 40 });
  const nose = loft([
    { x: 0.98, y: 0.76, w: 0.6, top: 0.26, bot: 0.31, n: 3.2 },
    { x: 1.15, y: 0.79, w: 0.595, top: 0.28, bot: 0.27, n: 3 },
    { x: 1.35, y: 0.81, w: 0.57, top: 0.28, bot: 0.26, n: 2.8 },
    { x: 1.5, y: 0.79, w: 0.52, top: 0.26, bot: 0.245, n: 2.6 },
    { x: 1.585, y: 0.75, w: 0.42, top: 0.2, bot: 0.2, n: 2.4 },
    { x: 1.625, y: 0.72, w: 0.28, top: 0.14, bot: 0.14, n: 2.2 },
    { x: 1.64, y: 0.715, w: 0.15, top: 0.08, bot: 0.08, n: 2.2 },
  ], M.paint, { steps: 7, seg: 48 });
  add(tub, nose);

  // Door waist pinstripes, door shut lines, handles and wordmark
  for (const s of SIDES) {
    const stripe = (y, mat) => {
      const pts = onSurf(tub, [0.17, 0.3, 0.45, 0.6, 0.75, 0.9, 0.99].map((x) => [x, y]), s);
      if (pts.length > 2) add(tube(pts, 0.007, mat, { radial: 6 }));
    };
    stripe(0.8, M.accent);
    stripe(0.77, M.accent);
    const shut = [];
    for (let i = 0; i <= 8; i++) shut.push([0.2, 0.9 - (0.38 * i) / 8]);
    for (let i = 1; i <= 10; i++) shut.push([0.2 + (0.74 * i) / 10, 0.52]);
    for (let i = 1; i <= 8; i++) shut.push([0.94, 0.52 + (0.38 * i) / 8]);
    const sp = onSurf(tub, shut, s, 0.0015);
    if (sp.length > 4) add(tube(sp, 0.0028, M.black, { radial: 5 }));
    const hh = surfaceAt(tub, [0.84, 0.84, s * 2], [0, 0, -s]);
    if (hh) add(box(0.1, 0.022, 0.02, M.chrome, 0.8, 0.85, hh.point.z + s * 0.008, 0.008));
    if (hh) add(wordmark(0.4, s > 0 ? '+z' : '-z', 0.55, 0.64, hh.point.z + s * 0.004));
  }
  // Floor mat and interior
  add(
    box(0.78, 0.008, 0.98, L.mat, 0.56, 0.475, 0, 0.003),
    box(0.17, 0.14, 0.4, M.black, 0.82, 0.55, 0, 0.03), // engine tunnel
  );

  // Bench seat with a leaning backrest
  add(
    box(0.46, 0.17, 1.0, M.black, 0.4, 0.55, 0, 0.04),
    loft([{ x: 0.17, y: 0.675, w: 0.5, top: 0.05, bot: 0.045, n: 3 }, { x: 0.4, y: 0.675, w: 0.5, top: 0.055, bot: 0.045, n: 3 }, { x: 0.62, y: 0.675, w: 0.49, top: 0.05, bot: 0.04, n: 3 }], M.seat, { steps: 5 }),
  );
  const back = box(0.1, 0.5, 1.0, M.seat, 0.2, 0.99, 0, 0.045);
  back.rotation.z = -0.1;
  add(back);

  // Nose details: lamps, indicators, bumper, plate, front wheel
  for (const s of SIDES) {
    const hit = surfaceAt(nose, [3, 0.88, s * 0.33], [-1, 0, 0]);
    if (hit) {
      const lamp = new THREE.Group();
      lamp.position.copy(hit.point).addScaledVector(hit.normal, -0.004);
      aim(lamp, hit.normal);
      lamp.add(
        mesh(new THREE.TorusGeometry(0.096, 0.01, 8, 28), M.black, 0, 0, 0),
        mesh(new THREE.CircleGeometry(0.092, 28), M.trim, 0, 0, 0.002),
        mesh(new THREE.TorusGeometry(0.083, 0.012, 8, 28), M.chrome, 0, 0, 0.008),
        mesh(new THREE.SphereGeometry(0.13, 24, 12, 0, Math.PI * 2, 0, 0.62).rotateX(Math.PI / 2), M.lens, 0, 0, -0.1),
      );
      add(lamp);
      add(flare(flares, hit.point.x + 0.08, hit.point.y, hit.point.z, 0.6));
    }
    const ind = surfaceAt(nose, [3, 0.66, s * 0.4], [-1, 0, 0]);
    if (ind) {
      const m = new THREE.Group();
      m.position.copy(ind.point).addScaledVector(ind.normal, -0.004);
      aim(m, ind.normal);
      m.add(
        mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.014, 16).rotateX(Math.PI / 2), M.chrome, 0, 0, 0.004),
        mesh(new THREE.SphereGeometry(0.036, 14, 8, 0, Math.PI * 2, 0, 1.2).rotateX(Math.PI / 2), M.amber, 0, 0, 0.002),
      );
      add(m);
    }
  }
  // Black lower bumper hugging the nose
  const bump = [];
  for (let i = 0; i <= 12; i++) {
    const z = -0.44 + (0.88 * i) / 12;
    const h = surfaceAt(nose, [3, 0.585, z], [-1, 0, 0]);
    if (h) bump.push([h.point.x + 0.02, 0.585, h.point.z]);
  }
  if (bump.length > 3) {
    add(tube(bump, 0.026, M.black, { radial: 10 }), sphere(0.027, M.black, ...bump[0]), sphere(0.027, M.black, ...bump[bump.length - 1]));
  }
  const pl = surfaceAt(nose, [3, 0.7, 0], [-1, 0, 0]);
  if (pl) {
    const holder = new THREE.Group();
    holder.position.copy(pl.point).addScaledVector(pl.normal, 0.012);
    aim(holder, pl.normal);
    holder.add(numberPlate('KA 03 AE 7714', '+z', 0, 0, 0, { w: 0.34 }));
    add(holder);
  }

  // Front fork legs with gaiters and the hugging mudguard
  const forkTop = (z) => [FA - 0.1, 0.56, z];
  const gaiter = [];
  for (let i = 0; i <= 12; i++) gaiter.push([0.026 + (i % 2 ? 0.004 : 0), i / 12]);
  for (const s of SIDES) {
    const z = s * 0.095;
    const lo = [FA, R, z];
    const mid = [FA - 0.04, 0.4, z];
    const hi = forkTop(z);
    const va = new THREE.Vector3(...mid);
    const dir = new THREE.Vector3(...hi).sub(va);
    const boot = spin(gaiter.map(([r, h]) => [r, h * dir.length()]), L.gaiter, 0, 0, 0, 'y', 14);
    boot.position.copy(va);
    boot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    add(rod(lo, mid, 0.024, L.alloy, 12), rod([FA - 0.02, 0.33, z], [FA - 0.08, 0.5, z], 0.014, M.chrome, 8), boot, cyl(0.03, 0.03, L.alloy, FA, R, z * 1.05, 'z', 12));
  }
  add(
    guard({ r: R, a0: Math.PI * 0.4, a1: Math.PI * 1.22, half: 0.085, gap: 0.022, lift: 0.028, mat: M.paint, x: FA, y: R, z: 0 }),
    rod([FA - 0.05, 0.45, -0.095], [FA - 0.05, 0.45, 0.095], 0.01, M.black),
  );

  // Windscreen: one curved piece in a black rubber surround, with a single wiper
  const scr = (u, v, grow = 0) => {
    const uu = u * 2 - 1;
    const hw = 0.5 + 0.07 * v + grow;
    const yb = 1.07 - grow * 0.6;
    const yt = 1.69 + grow * 0.4;
    const xb = 1.475;
    const xt = 1.2;
    return [xb + (xt - xb) * v + 0.075 * (1 - uu * uu) + 0.03 * uu * uu * uu * uu - grow * 0.1 * Math.abs(uu), yb + (yt - yb) * v, uu * hw];
  };
  const G = 0.036;
  const strips = [
    (u, t) => scr(u, -0.045 * t, G * t),
    (u, t) => scr(u, 1 + 0.045 * t, G * t),
    (u, t) => scr(0, u, G * t),
    (u, t) => scr(1, u, G * t),
  ];
  for (const fn of strips) add(surf(fn, 14, 2, M.trim));
  const glass = surf((u, v) => scr(u, v), 14, 6, M.glass, true);
  glass.castShadow = false;
  add(glass);
  const wiperA = scr(0.76, 0.05);
  const wiperB = scr(0.36, 0.7);
  const off = (p, d) => [p[0] + d, p[1], p[2]];
  add(
    rod(off(wiperA, 0.012), off(wiperB, 0.012), 0.0065, M.black, 6),
    rod(off(scr(0.86, 0.0), 0.012), off(scr(0.56, 0.38), 0.014), 0.0045, M.black, 6),
    sphere(0.013, M.black, ...off(scr(0.86, 0.0), 0.012)),
  );
  // A-pillars follow the screen edges
  for (const s of SIDES) {
    const p0 = scr(s > 0 ? 1 : 0, 0, 0.035);
    const p1 = scr(s > 0 ? 1 : 0, 0.5, 0.04);
    const p2 = scr(s > 0 ? 1 : 0, 1, 0.035);
    add(tube([[p0[0] + 0.02, p0[1] - 0.04, p0[2]], p1, [p2[0] - 0.015, p2[1] - 0.05, p2[2]]], 0.03, M.paint, { radial: 10 }));
  }

  // Roof with rounded plan, gutters and a front brow
  add(loft([
    { x: 0.08, y: 1.7, w: 0.5, top: 0.04, bot: 0.02, n: 3.2 },
    { x: 0.12, y: 1.705, w: 0.6, top: 0.045, bot: 0.02, n: 3.2 },
    { x: 0.5, y: 1.708, w: 0.64, top: 0.048, bot: 0.02, n: 3.2 },
    { x: 1.0, y: 1.706, w: 0.635, top: 0.048, bot: 0.02, n: 3.2 },
    { x: 1.25, y: 1.7, w: 0.61, top: 0.045, bot: 0.02, n: 3.2 },
    { x: 1.36, y: 1.69, w: 0.52, top: 0.04, bot: 0.02, n: 3.2 },
    { x: 1.405, y: 1.68, w: 0.34, top: 0.034, bot: 0.018, n: 3.2 },
    { x: 1.42, y: 1.675, w: 0.15, top: 0.03, bot: 0.016, n: 3.2 },
  ], M.paint, { steps: 5, seg: 40 }));
  for (const s of SIDES) {
    add(
      rod([0.14, 1.675, s * 0.655], [1.3, 1.665, s * 0.625], 0.009, M.black, 6),
      box(0.04, 0.06, 0.04, M.black, 0.9, 1.74, s * 0.15, 0.01),
    );
  }

  // Cab rear wall with a window, wire mesh, and posts
  add(
    box(0.05, 0.23, 1.26, M.paint, 0.15, 1.015, 0, 0.02),
    box(0.05, 0.14, 1.26, M.paint, 0.15, 1.6, 0, 0.02),
  );
  for (const s of SIDES) add(box(0.06, 0.8, 0.12, M.paint, 0.15, 1.3, s * 0.57, 0.025));
  const rearGlass = mesh(new THREE.PlaneGeometry(0.98, 0.37), M.glass, 0.12, 1.34, 0);
  rearGlass.rotation.y = -Math.PI / 2;
  rearGlass.castShadow = false;
  add(rearGlass);

  // Handlebar steering, instrument pod and dash
  add(
    rod([1.07, 0.98, 0], [0.97, 1.16, 0], 0.024, M.black, 10),
    loft([{ x: 0.9, y: 1.2, w: 0.1, top: 0.05, bot: 0.035, n: 2.6 }, { x: 0.97, y: 1.2, w: 0.115, top: 0.06, bot: 0.04, n: 2.6 }, { x: 1.04, y: 1.18, w: 0.1, top: 0.05, bot: 0.04, n: 2.6 }], L.dash, { steps: 4 }),
    tube([[0.86, 1.14, -0.34], [0.9, 1.15, -0.2], [0.95, 1.16, -0.06], [0.97, 1.16, 0], [0.95, 1.16, 0.06], [0.9, 1.15, 0.2], [0.86, 1.14, 0.34]], 0.013, M.black),
    box(0.1, 0.05, 0.36, L.dash, 1.14, 1.0, 0, 0.02),
  );
  for (const s of SIDES) {
    add(
      rod([0.88, 1.14, s * 0.27], [0.86, 1.14, s * 0.35], 0.021, L.grip, 12),
      cyl(0.012, 0.015, M.chrome, 0.86, 1.14, s * 0.36, 'z', 10),
      tube([[0.9, 1.16, s * 0.2], [0.96, 1.15, s * 0.3], [1.0, 1.14, s * 0.34]], 0.0065, L.alloy),
      box(0.05, 0.04, 0.06, M.black, 0.91, 1.14, s * 0.19, 0.012),
    );
  }
  const dialN = new THREE.Vector3(-0.55, 0.84, 0).normalize();
  [['dialSpeed', 0.045], ['dialFuel', -0.045]].forEach(([key, z]) => {
    const dial = mesh(new THREE.CircleGeometry(0.036, 24), L[key], 0.955, 1.255, z);
    dial.quaternion.setFromUnitVectors(Zc(1), dialN);
    dial.castShadow = false;
    add(dial);
  });

  // Mirrors on stalks from the A-pillars
  for (const s of SIDES) {
    add(
      tube([[1.36, 1.38, s * 0.585], [1.34, 1.38, s * 0.64], [1.3, 1.37, s * 0.7]], 0.007, M.black),
      sphere(0.06, M.black, 1.3, 1.36, s * 0.715, [0.2, 1, 0.72]),
    );
    const mg = mesh(new THREE.CircleGeometry(0.055, 20), M.chrome, 1.286, 1.36, s * 0.715);
    mg.rotation.y = -Math.PI / 2;
    mg.scale.set(0.72, 1, 1);
    add(mg);
  }

  /* Load deck: floor, ribbed drop-sides, headboard frame with wire mesh, tailgate */
  const BX0 = -1.545;
  add(
    box(1.64, 0.045, DECK, M.deck, (BX0 + 0.095) / 2, FLOOR - 0.022, 0, 0.01),
    box(1.64, 0.05, 0.06, M.chassis, (BX0 + 0.095) / 2, FLOOR - 0.065, DECK / 2 - 0.05, 0.01),
    box(1.64, 0.05, 0.06, M.chassis, (BX0 + 0.095) / 2, FLOOR - 0.065, -DECK / 2 + 0.05, 0.01),
  );
  for (const x of [-1.45, -1.05, -0.65, -0.2, 0.05]) add(box(0.05, 0.05, DECK - 0.1, M.chassis, x, FLOOR - 0.07, 0, 0.008));
  const SIDE_H = 0.34;
  for (const s of SIDES) {
    const side = ribbedPanel(1.52, SIDE_H, M.paint);
    side.position.set((BX0 + 0.095) / 2, FLOOR, s * (DECK / 2 - 0.012));
    g.add(side);
    add(
      box(1.64, 0.03, 0.004, M.tapeYellow, (BX0 + 0.095) / 2, FLOOR - 0.062, s * (DECK / 2 + 0.002)),
      box(0.62, 0.012, 0.004, M.tapeRed, -0.3, FLOOR - 0.03, s * (DECK / 2 + 0.017)),
      box(0.05, 0.42, 0.05, M.paint, BX0 + 0.04, FLOOR + 0.2, s * (DECK / 2 - 0.028), 0.014),
      box(0.05, 0.42, 0.05, M.paint, 0.07, FLOOR + 0.2, s * (DECK / 2 - 0.028), 0.014),
      cyl(0.015, 0.1, M.steel, -0.2, FLOOR + 0.012, s * (DECK / 2 + 0.014), 'x', 8),
      cyl(0.015, 0.1, M.steel, -0.7, FLOOR + 0.012, s * (DECK / 2 + 0.014), 'x', 8),
      cyl(0.015, 0.1, M.steel, -1.2, FLOOR + 0.012, s * (DECK / 2 + 0.014), 'x', 8),
      box(0.035, 0.06, 0.012, M.steel, BX0 + 0.04, FLOOR + 0.34, s * (DECK / 2 + 0.01), 0.004),
      box(0.035, 0.06, 0.012, M.steel, 0.07, FLOOR + 0.34, s * (DECK / 2 + 0.01), 0.004),
      rod([0.095, FLOOR + 0.2, s * 0.665], [0.095, 1.58, s * 0.665], 0.02, M.paint, 10), // headboard frame posts
    );
  }
  const head = ribbedPanel(DECK - 0.1, SIDE_H, M.paint);
  head.rotation.y = Math.PI / 2;
  head.position.set(0.085, FLOOR, 0);
  g.add(head);
  for (const y of [1.12, 1.57]) add(rod([0.095, y, -0.665], [0.095, y, 0.665], 0.016, M.paint, 10));
  const grille = mesh(new THREE.PlaneGeometry(1.3, 0.43), L.mesh, 0.098, 1.345, 0);
  grille.material.map.repeat.set(26, 9);
  grille.rotation.y = Math.PI / 2;
  grille.castShadow = false;
  add(grille);
  add(box(0.04, 0.1, DECK - 0.04, M.chassis, -1.535, 0.585, 0, 0.012)); // rear bumper beam
  add(box(0.03, 0.05, DECK - 0.4, M.chevron, -1.56, 0.5, 0, 0.004));
  const rearPlate = new THREE.Group();
  rearPlate.position.set(-1.57, 0.43, 0);
  rearPlate.add(numberPlate('KA 03 AE 7714', '-x', 0, 0, 0, { w: 0.36 }));
  add(rearPlate, rod([-1.55, 0.5, -0.17], [-1.58, 0.4, -0.17], 0.006, M.black), rod([-1.55, 0.5, 0.17], [-1.58, 0.4, 0.17], 0.006, M.black));
  for (const s of SIDES) {
    add(
      box(0.05, 0.14, 0.11, M.black, -1.555, 0.575, s * 0.6, 0.015),
      box(0.03, 0.1, 0.075, M.tail, -1.58, 0.58, s * 0.6, 0.015),
      box(0.03, 0.045, 0.075, M.amber, -1.58, 0.505, s * 0.6, 0.012),
      box(0.012, 0.03, 0.05, M.reflector, -1.56, 0.64 - 0.03, s * 0.62 - s * 0.14, 0.004),
    );
    add(guard({ r: R, a0: Math.PI * 0.62, a1: Math.PI * 1.45, half: 0.088, gap: 0.025, lift: 0.025, mat: M.paint, x: RA, y: R, z: s * 0.62 }));
    add(box(0.012, 0.17, 0.15, M.flap, RA - 0.3, 0.3, s * 0.62, 0.006));
    add(rod([RA - 0.28, 0.5, s * 0.62], [RA - 0.3, 0.38, s * 0.62], 0.006, M.black));
  }

  // Tailgate on its bottom hinge
  const gate = new THREE.Group();
  gate.position.set(BX0, FLOOR, 0);
  gate.userData.dynamic = true;
  const panel = ribbedPanel(DECK - 0.1, SIDE_H - 0.005, M.paint);
  panel.rotation.y = Math.PI / 2;
  gate.add(panel);
  gate.add(
    box(0.012, 0.2, 0.78, M.paint, -0.03, 0.17, 0, 0.004),
    wordmark(0.66, '-x', -0.0365, 0.17, 0),
    box(0.004, 0.026, DECK - 0.16, M.tapeRed, -0.032, 0.058, 0),
  );
  for (const s of SIDES) {
    gate.add(
      box(0.03, 0.05, 0.016, M.steel, -0.016, SIDE_H - 0.02, s * (DECK / 2 - 0.1), 0.005),
      box(0.04, 0.025, 0.02, M.steel, -0.034, 0.0, s * 0.58, 0.005),
    );
  }
  bake(gate);
  g.add(gate);

  /* Cargo: 20 litre water cans and cartons, loaded front to back */
  const load = new THREE.Group();
  g.add(load);
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 4; j++) place(cargo, load, waterJar(), -0.14 - i * 0.3, FLOOR, -0.45 + j * 0.3);
  }
  place(cargo, load, carton(0.4, 0.36, 0.42), -0.88, FLOOR, -0.25, 0.04);
  place(cargo, load, carton(0.4, 0.36, 0.42), -0.9, FLOOR, 0.24, -0.05);
  place(cargo, load, carton(0.4, 0.34, 0.42), -1.3, FLOOR, -0.25, -0.03);
  place(cargo, load, carton(0.4, 0.34, 0.42), -1.3, FLOOR, 0.24, 0.06);
  place(cargo, load, carton(0.36, 0.26, 0.34), -0.88, FLOOR + 0.36, -0.25, 0.2);

  add(steelWheel(wheels, FA, 0.0001, { hub: 'out' }), steelWheel(wheels, RA, 0.62, { hub: 'out' }), steelWheel(wheels, RA, -0.62, { hub: 'out' }));
  add(contactShadow(4.4, 2.5));
  bake(g);

  return {
    group: g, wheels, flares, cargo,
    setBay: (t) => { gate.rotation.z = t * 1.57; },
    size: { length: 3.2, width: 1.46, height: 1.76 },
    bayYaw: 2.5,
  };
}
