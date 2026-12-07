import * as THREE from 'three';
import {
  M, box, cyl, limb, tube, sphere, steeringWheel, numberPlate, wordmark, flare,
  carton, sack, crate, place, bake, contactShadow,
} from '../kit.js';
import {
  P, hull, sweep, rrect, ellipseProfile, corrugated, headlamp, doorMirror, hex, wheelFour, addWheelsFour,
} from './parts-four.js';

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
  const FLOOR = 0.74;
  const tyre = { r: R, w: 0.15, rimR: 0.158, studs: 4, boltR: 0.064, nut: 0.0105, slots: 4 };

  /* Cab: lofted shell with tumblehome, rounded corners and real window openings */
  const k = (x, y0, ys, y1, yc, w0, ws, w1, rb = 0.06, rs = 0.25, r1 = 0.12) => ({ x, y0, ys, y1, yc, w0, ws, w1, rb, rs, r1 });
  const cab = hull({
    keys: [
      k(0.400, 0.46, 1.10, 1.70, 1.73, 0.62, 0.64, 0.56, 0.06, 0.2, 0.09),
      k(0.425, 0.46, 1.10, 1.76, 1.80, 0.69, 0.71, 0.62, 0.06, 0.22, 0.1),
      k(0.470, 0.46, 1.10, 1.79, 1.84, 0.715, 0.74, 0.655, 0.06, 0.24, 0.11),
      k(1.100, 0.46, 1.10, 1.775, 1.825, 0.72, 0.745, 0.665, 0.06, 0.25, 0.12),
      k(1.270, 0.46, 1.09, 1.73, 1.765, 0.72, 0.745, 0.675, 0.06, 0.25, 0.1),
      k(1.460, 0.46, 1.085, 1.435, 1.465, 0.72, 0.745, 0.7, 0.06, 0.22, 0.075),
      k(1.660, 0.46, 1.04, 1.12, 1.145, 0.72, 0.745, 0.72, 0.06, 0.1, 0.05),
      k(1.800, 0.46, 0.96, 1.07, 1.085, 0.72, 0.745, 0.735, 0.06, 0.1, 0.05),
      k(1.870, 0.46, 0.9, 1.03, 1.04, 0.72, 0.74, 0.73, 0.06, 0.1, 0.05),
      k(1.900, 0.46, 0.88, 0.99, 1.0, 0.70, 0.715, 0.705, 0.05, 0.1, 0.05),
      k(1.915, 0.46, 0.86, 0.95, 0.955, 0.63, 0.645, 0.63, 0.05, 0.1, 0.05),
    ],
    cnt: { cd: 22, de: 24, bc: 18 },
    front: { bulge: 0.03 },
    windows: [
      { kind: 'side', poly: [[0.665, 1.16, 0.04], [1.5, 1.16, 0.05], [1.255, 1.69, 0.07], [0.665, 1.69, 0.07]] },
      { kind: 'top', poly: [[1.33, -0.55, 0.07], [1.33, 0.55, 0.07], [1.6, 0.64, 0.05], [1.6, -0.64, 0.05]] },
    ],
    holes: [(x, y, az) => az > 0.4 && (x - FA) ** 2 + (y - R) ** 2 < 0.355 ** 2],
  });
  g.add(cab.group);

  // Roof drip rails, door seams, handles, belt crease and arch lips
  for (const s of [-1, 1]) {
    const rail = cab.edgePath(cab.anchors.D0 + 2, 0.5, 1.28, 12).map(([x, y, z]) => [x, y + 0.004, s * z]);
    g.add(tube(rail, 0.0075, P.plastic, { radial: 6 }));
    g.add(cab.ribbon('side', [[0.585, 1.73], [0.585, 0.52]], P.seal, { width: 0.005, lift: 0.0012, sides: [s] }));
    g.add(cab.ribbon('side', [[1.58, 0.52], [1.58, 1.0], [1.54, 1.12]], P.seal, { width: 0.005, lift: 0.0012, sides: [s] }));
    g.add(cab.ribbon('side', [[0.585, 0.985], [1.58, 0.985]], P.seal, { width: 0.004, lift: 0.001, sides: [s] }));
    const grip = cab.sideAt(0.78, 1.0, s);
    const n = cab.normalOf('side', 0.78, 1.0, s);
    g.add(box(0.13, 0.03, 0.026, P.plastic, grip.x, grip.y, grip.z + n.z * 0.011, 0.011));
    g.add(box(0.05, 0.03, 0.02, P.plastic, 0.78 - 0.07, 1.0, cab.sideAt(0.71, 1.0, s).z + s * 0.007, 0.008));
    const lock = cab.sideAt(0.78, 1.045, s);
    g.add(cyl(0.011, 0.008, M.chrome, lock.x + 0.14, lock.y + 0.05, lock.z + s * 0.004, 'z', 12));
    // Wheel-arch lip, following the skin around the opening
    const lip = [];
    for (let i = 0; i <= 26; i++) {
      const a = 0.5 + ((Math.PI - 1.0) * i) / 26;
      const x = FA + 0.362 * Math.cos(a);
      const y = R + 0.362 * Math.sin(a);
      lip.push([x, y, cab.sideAt(x, Math.max(0.47, y), s).z + s * 0.012]);
    }
    g.add(sweep(ellipseProfile(0.026, 0.013, 10), lip, P.plastic, { up: [0, 0, 1] }));
    // Indicator repeater and mirror
    const rep = cab.sideAt(1.52, 0.8, s);
    g.add(box(0.07, 0.025, 0.014, P.amberLens, rep.x, rep.y, rep.z + s * 0.004, 0.006));
    const m = cab.sideAt(1.5, 1.27, s);
    const mir = doorMirror(s, { reach: 0.2, w: 0.15, h: 0.24, drop: 0.12 });
    mir.position.set(m.x, m.y, m.z);
    g.add(mir);
    g.add(wordmark(0.56, s > 0 ? '+z' : '-z', 1.0, 0.82, cab.sideAt(1.0, 0.82, s).z + s * 0.004));
  }

  // Windscreen cowl, wipers and rear glass
  g.add(cab.ribbon('top', [[1.625, -0.66], [1.625, 0.66]], P.plastic, { width: 0.05, lift: 0.004 }));
  for (const [zb, zt] of [[-0.33, -0.05], [0.12, 0.4]]) {
    const a = cab.topAt(1.585, zb);
    const b = cab.topAt(1.4, zt);
    g.add(tube([[a.x, a.y + 0.012, a.z], [(a.x + b.x) / 2, (a.y + b.y) / 2 + 0.014, (a.z + b.z) / 2], [b.x, b.y + 0.014, b.z]], 0.006, P.plastic, { radial: 5 }));
  }
  g.add(box(0.008, 0.31, 0.95, P.seal, 0.3965, 1.43, 0, 0.004));
  g.add(box(0.006, 0.27, 0.9, M.glass, 0.393, 1.43, 0));

  /* Interior seen through the glass */
  g.add(box(1.3, 0.04, 1.3, M.trim, 1.05, 0.58, 0)); // floor
  g.add(box(0.26, 0.2, 1.3, P.plastic, 1.5, 1.0, 0, 0.06)); // dashboard
  for (const z of [-0.34, 0.34]) {
    g.add(box(0.44, 0.12, 0.44, M.seat, 0.86, 0.74, z, 0.04));
    const back = box(0.11, 0.52, 0.44, M.seat, 0.6, 1.04, z, 0.04);
    back.rotation.z = 0.12;
    g.add(back);
    g.add(box(0.08, 0.16, 0.24, M.seat, 0.55, 1.4, z, 0.03));
  }
  g.add(box(0.03, 0.8, 1.3, M.seat, 0.44, 1.2, 0, 0.01)); // rear trim panel
  g.add(box(0.8, 0.02, 1.2, M.trim, 0.85, 1.7, 0, 0.01)); // headliner
  for (const s of [-1, 1]) g.add(box(0.9, 0.6, 0.02, M.seat, 1.0, 0.86, s * 0.69, 0.01)); // door cards
  g.add(steeringWheel(0.165, [1.44, 0.96, 0.34], [1.24, 1.13, 0.34]));

  /* Front end: black bumper, headlamps, grille */
  const bx = (z) => 1.935 - 0.12 * (Math.abs(z) / 0.78) ** 3.2;
  const bPath = Array.from({ length: 25 }, (_, i) => {
    const z = -0.78 + (1.56 * i) / 24;
    return [bx(z), 0.445, z];
  });
  g.add(sweep(rrect(0.11, 0.2, 0.05, 5), bPath, P.plastic, { up: [0, 1, 0] }));
  g.add(numberPlate('KA 05 AG 4821', '+x', bx(0) + 0.057, 0.455, 0, { w: 0.4 }));
  for (const s of [-1, 1]) {
    const fz = s * 0.52;
    g.add(cyl(0.05, 0.02, P.dark, bx(fz) + 0.05, 0.425, fz, 'x', 20)); // fog lamp recess
    g.add(cyl(0.028, 0.012, M.lens, bx(fz) + 0.044, 0.425, fz, 'x', 16));
    g.add(sphere(0.012, P.bulb, bx(fz) + 0.054, 0.425, fz));
    g.add(box(0.03, 0.05, 0.1, P.amberLens, bx(s * 0.69) + 0.04, 0.45, s * 0.69, 0.012)); // bumper indicator
    const lz = s * 0.545;
    const lamp = headlamp({ w: 0.35, h: 0.2, d: 0.1, amberSide: s });
    lamp.position.set(cab.frontX(lz, 0.8) + 0.004, 0.8, lz);
    lamp.rotation.y = -s * 0.34;
    g.add(lamp);
    g.add(flare(flares, cab.frontX(lz, 0.8) + 0.07, 0.8, lz, 0.75));
  }
  const gx = cab.frontX(0, 0.74);
  g.add(box(0.03, 0.2, 0.62, P.plastic, gx + 0.004, 0.745, 0, 0.012)); // grille panel
  for (let i = 0; i < 5; i++) g.add(box(0.012, 0.01, 0.56, P.dark, gx + 0.018, 0.68 + i * 0.03, 0, 0.003));
  g.add(box(0.016, 0.026, 0.66, M.chrome, gx + 0.014, 0.81, 0, 0.008)); // badge bar
  g.add(box(0.02, 0.05, 0.05, M.chrome, gx + 0.02, 0.81, 0, 0.012));
  g.add(box(0.02, 0.012, 0.3, P.seal, gx - 0.004, 0.545, 0, 0.004)); // tow-hook slot
  // Bonnet-nose seams
  g.add(box(0.008, 0.006, 1.3, P.seal, cab.frontX(0, 0.955) - 0.014, 0.945, 0, 0.002));

  /* Chassis and running gear */
  for (const s of [-1, 1]) {
    g.add(box(2.7, 0.1, 0.06, M.chassis, -0.52, 0.5, s * 0.33));
    g.add(box(2.7, 0.012, 0.1, M.chassis, -0.52, 0.55, s * 0.33));
    g.add(box(2.7, 0.012, 0.1, M.chassis, -0.52, 0.45, s * 0.33));
    // Semi-elliptic leaf springs with eyes
    for (const [len, sag, y] of [[1.0, 0.04, R + 0.056], [0.82, 0.032, R + 0.044], [0.62, 0.024, R + 0.033], [0.4, 0.016, R + 0.022]]) {
      const pts = Array.from({ length: 13 }, (_, i) => {
        const t = -1 + (2 * i) / 12;
        return [RA + t * (len / 2), y + sag * (1 - t * t) - 0.012, s * 0.42];
      });
      g.add(sweep(rrect(0.062, 0.012, 0.004, 2), pts, M.chassis, { up: [0, 0, 1] }));
    }
    for (const dx of [-0.5, 0.5]) g.add(cyl(0.018, 0.075, M.chassis, RA + dx, R + 0.056, s * 0.42, 'z', 10));
    for (const dx of [-0.08, 0.08]) g.add(box(0.016, 0.1, 0.09, M.chassis, RA + dx, R + 0.03, s * 0.42)); // U-bolt plates
    g.add(box(0.012, 0.3, 0.26, M.flap, RA - 0.36, 0.31, s * 0.6));
    g.add(box(0.012, 0.24, 0.2, M.flap, FA - 0.38, 0.33, s * 0.64)); // front mud flaps
    // Front: strut and lower arm
    g.add(cyl(0.03, 0.4, M.chassis, FA, 0.44, s * 0.56, 'y', 10));
    g.add(limb([FA, 0.3, s * 0.64], [FA + 0.04, 0.34, s * 0.3], 0.018, M.chassis));
    g.add(limb([FA, 0.3, s * 0.64], [FA - 0.2, 0.33, s * 0.3], 0.018, M.chassis));
  }
  for (const x of [-1.8, -1.2, -0.3, 0.3]) g.add(box(0.06, 0.08, 0.7, M.chassis, x, 0.5, 0));
  g.add(cyl(0.04, 1.2, M.chassis, RA, R, 0, 'z', 14));
  g.add(sphere(0.12, M.chassis, RA, R, 0.04, [1, 1, 0.9])); // differential
  g.add(cyl(0.025, 1.7, M.chassis, 0.0, 0.33, 0.04, 'x', 10)); // prop shaft
  g.add(box(0.5, 0.2, 0.22, P.plastic, -0.08, 0.42, -0.56, 0.05)); // fuel tank
  for (const dx of [-0.2, 0.0]) g.add(box(0.016, 0.22, 0.24, M.chassis, -0.08 + dx, 0.42, -0.56, 0.003));
  g.add(box(0.3, 0.2, 0.18, P.plastic, 0.02, 0.42, 0.58, 0.03)); // battery box
  g.add(cyl(0.065, 0.42, M.chassis, -0.25, 0.34, 0.22, 'x', 14)); // gearbox
  g.add(tube([[0.5, 0.36, 0.2], [-0.1, 0.34, 0.22], [-1.0, 0.36, 0.3], [-1.55, 0.38, 0.5]], 0.022, M.chassis)); // exhaust
  g.add(cyl(0.075, 0.5, M.chassis, -1.4, 0.4, 0.5, 'x', 14)); // silencer
  g.add(box(0.74, 0.32, W - 0.52, M.trim, FA, 0.5, 0)); // closes the view through the arches
  const spare = new THREE.Group();
  spare.position.set(-1.5, 0.5, 0);
  spare.rotation.x = Math.PI / 2;
  spare.add(wheelFour(tyre));
  g.add(spare);

  /* Load deck */
  g.add(box(2.26, 0.05, W, M.deck, -0.76, FLOOR - 0.025, 0));
  for (let z = -0.66; z <= 0.67; z += 0.11) g.add(box(2.2, 0.004, 0.012, M.chassis, -0.76, FLOOR + 0.001, z));
  for (const x of [-1.8, -1.3, -0.76, -0.22, 0.3]) g.add(box(0.05, 0.07, W - 0.04, M.chassis, x, FLOOR - 0.085, 0));
  for (const s of [-1, 1]) {
    g.add(box(2.28, 0.05, 0.05, M.chassis, -0.76, FLOOR - 0.045, s * (W / 2 - 0.02), 0.01)); // deck edge rail
    const side = new THREE.Group();
    side.position.set(-0.76, FLOOR, s * (W / 2 - 0.026));
    side.add(corrugated({ length: 2.1, height: 0.31, pitch: 0.2, depth: 0.012, flip: s < 0, mat: M.paint }));
    side.add(box(2.2, 0.045, 0.05, M.paint, 0, 0.318, 0, 0.02));
    side.add(box(2.2, 0.036, 0.04, M.paint, 0, 0.018, 0, 0.012));
    g.add(side);
    for (const x of [-1.6, -0.76, 0.08]) g.add(cyl(0.014, 0.075, M.chassis, x, FLOOR + 0.008, s * (W / 2 + 0.004), 'x', 10)); // hinge barrels
    for (const x of [-1.5, -0.76, -0.02]) g.add(box(0.034, 0.034, 0.03, M.chassis, x, FLOOR - 0.07, s * (W / 2 + 0.012), 0.008)); // rope hooks
    g.add(box(2.2, 0.04, 0.004, M.tapeYellow, -0.76, FLOOR - 0.065, s * (W / 2 + 0.002)));
    for (const x of [-1.865, 0.345]) {
      g.add(box(0.055, 0.38, 0.055, M.paint, x, FLOOR + 0.17, s * (W / 2 - 0.03), 0.02)); // corner posts
      g.add(box(0.03, 0.05, 0.025, M.chassis, x + (x < 0 ? 0.04 : -0.04), FLOOR + 0.3, s * (W / 2 + 0.006), 0.006)); // latch
    }
    // Rear bumper with tail lamps built in
    g.add(box(0.06, 0.1, 0.46, P.plastic, -1.905, 0.58, s * 0.5, 0.025));
    g.add(box(0.045, 0.1, 0.15, P.redLens, -1.935, 0.58, s * 0.62, 0.014));
    g.add(box(0.045, 0.1, 0.07, P.amberLens, -1.935, 0.58, s * 0.5, 0.014));
    g.add(box(0.045, 0.1, 0.06, M.lens, -1.935, 0.58, s * 0.425, 0.014));
    g.add(box(0.02, 0.05, 0.06, M.reflector, -1.93, 0.5, s * 0.7, 0.008));
    g.add(box(0.056, 0.1, 0.1, M.tail, -1.88, 0.62, s * 0.68, 0.012)); // bright lamp body for night mode
  }
  g.add(box(0.06, 0.1, W - 0.04, M.chassis, -1.87, 0.63, 0));
  g.add(box(0.05, 0.06, W - 0.2, M.chevron, -1.9, 0.47, 0));
  g.add(numberPlate('KA 05 AG 4821', '-x', -1.935, 0.58, 0, { w: 0.3 }));
  // Headboard behind the cab, with the tubular guard above it
  const head = corrugated({ length: W - 0.1, height: 0.34, pitch: 0.2, depth: 0.012, mat: M.paint });
  head.position.set(0.345, FLOOR, 0);
  head.rotation.y = -Math.PI / 2;
  g.add(head);
  g.add(box(0.05, 0.045, W - 0.06, M.paint, 0.345, FLOOR + 0.34, 0, 0.02));
  for (const s of [-1, 1]) {
    g.add(limb([0.345, FLOOR + 0.3, s * 0.68], [0.345, 1.62, s * 0.68], 0.022, M.paint));
    g.add(sphere(0.026, M.paint, 0.345, 1.62, s * 0.68));
    g.add(limb([0.345, 1.4, s * 0.68], [0.55, 1.28, s * 0.68], 0.012, M.chassis));
  }
  for (const y of [1.22, 1.42, 1.62]) g.add(limb([0.345, y, -0.68], [0.345, y, 0.68], 0.016, M.paint));
  for (const z of [-0.34, 0, 0.34]) g.add(limb([0.345, 1.1, z], [0.345, 1.62, z], 0.011, M.paint));

  // Tailgate, hinged along the deck edge
  const gate = new THREE.Group();
  gate.position.set(-1.89, FLOOR, 0);
  gate.userData.dynamic = true;
  const panel = corrugated({ length: W - 0.12, height: 0.31, pitch: 0.2, depth: 0.012, mat: M.paint });
  panel.rotation.y = -Math.PI / 2;
  gate.add(panel);
  gate.add(box(0.05, 0.045, W - 0.04, M.paint, 0, 0.318, 0, 0.02));
  gate.add(box(0.04, 0.036, W - 0.04, M.paint, 0, 0.018, 0, 0.012));
  for (const s of [-1, 1]) {
    gate.add(box(0.05, 0.31, 0.05, M.paint, 0, 0.16, s * (W / 2 - 0.045), 0.02));
    gate.add(cyl(0.015, 0.08, M.chassis, 0, 0.012, s * (W / 2 - 0.04), 'z', 10));
    gate.add(box(0.03, 0.06, 0.03, M.chassis, -0.035, 0.3, s * (W / 2 - 0.045), 0.008)); // latch hook
  }
  gate.add(wordmark(0.8, '-x', -0.03, 0.16, 0));
  gate.add(box(0.004, 0.035, W - 0.14, M.tapeRed, -0.026, 0.035, 0));
  g.add(gate);

  /* Cargo, loaded from the cab end backwards */
  const load = new THREE.Group();
  g.add(load);
  place(cargo, load, carton(0.5, 0.4, 0.44), 0.04, FLOOR, -0.42);
  place(cargo, load, carton(0.5, 0.4, 0.44), 0.04, FLOOR, 0.06);
  place(cargo, load, carton(0.48, 0.36, 0.4), 0.05, FLOOR, 0.52, 0.04);
  place(cargo, load, carton(0.46, 0.34, 0.4), 0.02, FLOOR + 0.4, -0.2, 0.12);
  place(cargo, load, crate(), -0.52, FLOOR, -0.46);
  place(cargo, load, crate(), -0.52, FLOOR + 0.29, -0.46);
  place(cargo, load, carton(0.56, 0.5, 0.5), -0.56, FLOOR, 0.36, -0.06);
  place(cargo, load, carton(0.36, 0.22, 0.3), -0.52, FLOOR + 0.58, -0.46, 0.2);
  place(cargo, load, sack(), -1.14, FLOOR, -0.3, 0.1);
  place(cargo, load, sack(), -1.16, FLOOR + 0.17, -0.26, -0.15);
  place(cargo, load, sack(), -1.12, FLOOR, 0.36, 1.5);
  place(cargo, load, carton(0.4, 0.3, 0.34), -1.55, FLOOR, 0.36, 0.2);
  place(cargo, load, carton(0.36, 0.26, 0.3), -1.56, FLOOR, -0.38, -0.1);

  addWheelsFour(g, wheels, [
    [FA, 0.64, tyre], [FA, -0.64, tyre],
    [RA, 0.64, tyre], [RA, -0.64, tyre],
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
