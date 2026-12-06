// The things a visitor can say they are moving, as 3D models at their real size from the catalogue in order.js.
// Each model stands on y = 0, centred on its footprint, its length along x and its width along z. The front of an
// appliance (a door, a handle) faces -x, the back of the vehicle, where the camera looks in from.
import * as THREE from 'three';
import { M, box, cyl, carton, sack, waterJar } from './kit.js';
import { ITEM } from '../order.js';

const mat = (color, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const I = {
  white: mat(0xeceeee, 0.32, 0.05),
  steel: mat(0x6f7d78, 0.42, 0.45), // the grey-green of a steel almirah
  dark: mat(0x1d2024, 0.5),
  glass: mat(0x22303a, 0.12, 0.3),
  fabric: mat(0x3f5f6b, 0.95),
  cushion: mat(0x4d7280, 0.95),
  mattress: mat(0xefeae0, 0.95),
  band: mat(0x8f99a3, 0.9),
  shell: mat(0x24323f, 0.45),
  wood: mat(0x8a5a36, 0.7),
  plastic: mat(0xe7e4dc, 0.55),
  print: mat(0x1c1d20, 0.6),
};

const group = (...parts) => {
  const g = new THREE.Group();
  g.add(...parts);
  return g;
};

const BUILD = {
  parcel: (w, h, d) => carton(w, h, d),
  carton: (w, h, d) => carton(w, h, d),
  waterCan: () => waterJar(),
  sack: (w) => sack(w),
  suitcase: (w, h, d) => group(
    box(w, h - 0.05, d, I.shell, 0, 0.05 + (h - 0.05) / 2, 0, 0.04),
    box(w + 0.004, 0.025, d + 0.004, I.dark, 0, 0.05 + (h - 0.05) / 2, 0, 0.01), // zip
    box(0.16, 0.025, 0.035, I.dark, 0, h - 0.012, 0, 0.01), // handle
    ...[-1, 1].map((s) => cyl(0.025, 0.02, I.dark, s * (w / 2 - 0.05), 0.025, d / 2 - 0.05, 'x', 12)),
  ),
  // The box it came in, with the set printed on both sides.
  tv: (w, h, d) => group(
    carton(w, h, d),
    ...[-1, 1].map((s) => box(w * 0.72, h * 0.55, 0.003, I.print, 0, h * 0.52, s * (d / 2 + 0.002))),
  ),
  washer: (w, h, d) => group(
    box(w, h, d, I.white, 0, h / 2, 0, 0.03),
    cyl(0.2, 0.02, M.chrome, -w / 2 - 0.004, h * 0.45, 0, 'x', 28),
    cyl(0.16, 0.024, I.glass, -w / 2 - 0.006, h * 0.45, 0, 'x', 28),
    box(0.01, 0.07, d * 0.86, I.dark, -w / 2 - 0.003, h - 0.07, 0),
  ),
  fridge: (w, h, d) => group(
    box(w, h, d, I.white, 0, h / 2, 0, 0.035),
    box(0.006, 0.012, d * 0.94, I.dark, -w / 2 - 0.002, h * 0.66, 0), // freezer door line
    box(0.025, 0.24, 0.03, M.chrome, -w / 2 - 0.018, h * 0.8, d * 0.36),
    box(0.025, 0.42, 0.03, M.chrome, -w / 2 - 0.018, h * 0.42, d * 0.36),
  ),
  sofa: (w, h, d) => {
    const seat = (w - 0.36) / 3;
    return group(
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => cyl(0.025, 0.06, I.dark, sx * (w / 2 - 0.1), 0.03, sz * (d / 2 - 0.1), 'y', 10))),
      box(w, 0.32, d, I.fabric, 0, 0.22, 0, 0.04),
      box(w - 0.04, h - 0.38, 0.2, I.fabric, 0, 0.38 + (h - 0.38) / 2, -d / 2 + 0.1, 0.06),
      ...[-1, 1].map((s) => box(0.18, 0.28, d, I.fabric, s * (w / 2 - 0.09), 0.52, 0, 0.05)),
      ...[0, 1, 2].map((k) => box(seat - 0.02, 0.12, d - 0.24, I.cushion, -w / 2 + 0.18 + seat * (k + 0.5), 0.44, 0.1, 0.04)),
    );
  },
  mattress: (w, h, d) => group(
    box(w, h, d, I.mattress, 0, h / 2, 0, 0.05),
    box(w + 0.004, 0.04, d + 0.004, I.band, 0, h / 2, 0, 0.015),
  ),
  almirah: (w, h, d) => group(
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(0.05, 0.06, 0.05, I.dark, sx * (w / 2 - 0.05), 0.03, sz * (d / 2 - 0.05)))),
    box(w, h - 0.06, d, I.steel, 0, 0.06 + (h - 0.06) / 2, 0, 0.012),
    box(0.006, h - 0.2, 0.004, I.dark, 0, 0.06 + (h - 0.06) / 2, d / 2 + 0.002), // where the doors meet
    box(0.02, 0.16, 0.02, M.chrome, 0.05, h * 0.55, d / 2 + 0.012),
  ),
  table: (w, h, d) => group(
    box(w, 0.04, d, I.wood, 0, h - 0.02, 0, 0.01),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(0.05, h - 0.04, 0.05, I.wood, sx * (w / 2 - 0.07), (h - 0.04) / 2, sz * (d / 2 - 0.07)))),
  ),
  chair: (w, h, d) => group(
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => cyl(0.016, 0.44, I.plastic, sx * (w / 2 - 0.04), 0.22, sz * (d / 2 - 0.05), 'y', 10))),
    box(w, 0.035, d - 0.04, I.plastic, 0, 0.455, 0, 0.015),
    box(w - 0.02, h - 0.48, 0.03, I.plastic, 0, 0.47 + (h - 0.48) / 2, -d / 2 + 0.04, 0.015),
  ),
};

/**
 * A model of the item, in the given pose from its catalogue entry: built in its first pose, then turned onto its
 * side if this pose says so (a mattress on its edge), and set back on y = 0 and centred.
 */
export function buildItem(id, poseIndex = 0) {
  const item = ITEM[id];
  const model = BUILD[id](...item.poses[0].size);
  const turn = item.poses[poseIndex]?.rx ?? 0;
  const g = new THREE.Group();
  g.add(model);
  if (turn) {
    model.rotation.x = turn;
    const bounds = new THREE.Box3().setFromObject(model);
    const mid = bounds.getCenter(new THREE.Vector3());
    model.position.set(-mid.x, -bounds.min.y, -mid.z);
  }
  return g;
}

/** Frees the geometry of a model that is no longer used. The materials are shared, so they stay. */
export function disposeItem(root) {
  root.traverse((o) => o.geometry?.dispose());
}
