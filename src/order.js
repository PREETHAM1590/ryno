// What the visitor is moving: a catalogue of everyday items with real sizes and weights, a packer that stacks them
// into each vehicle's load space, and the smallest vehicle that takes them all. No DOM or three.js here, so it runs
// under `node --test`.
import { VEHICLES, ORDER } from './data.js';

/**
 * One way an item can ride. `size` is [length along the vehicle, height, width across it] in metres. `floor` means
 * it must stand on the load floor, `top` that other things may be stacked on it, and `rx` turns the model onto its
 * side for this pose (a mattress on its edge).
 */
const pose = (size, { floor = false, top = true, rx = 0 } = {}) => ({ size, floor, top, rx });

/** The items, in the order the picker lists them. `one` and `many` are how a sentence counts them. */
export const ITEMS = [
  { id: 'parcel', name: 'Small parcel', one: 'small parcel', many: 'small parcels', note: 'Documents, a shoebox', kg: 3, icon: 'cube', poses: [pose([0.32, 0.12, 0.24])] },
  { id: 'carton', name: 'Carton', one: 'carton', many: 'cartons', note: 'Packed, up to 15 kg', kg: 15, icon: 'package', poses: [pose([0.45, 0.4, 0.45])] },
  { id: 'waterCan', name: '20 L water can', one: 'water can', many: 'water cans', note: 'About 21 kg full', kg: 21, icon: 'drop', poses: [pose([0.27, 0.47, 0.27], { top: false })] },
  { id: 'sack', name: 'Sack of rice or atta', one: 'sack', many: 'sacks', note: '25 kg bag', kg: 25, icon: 'grains', poses: [pose([0.62, 0.2, 0.4])] },
  { id: 'suitcase', name: 'Suitcase', one: 'suitcase', many: 'suitcases', note: 'Large, packed', kg: 20, icon: 'suitcase-rolling', poses: [pose([0.45, 0.7, 0.28], { top: false })] },
  { id: 'tv', name: 'TV in its box', one: 'TV', many: 'TVs', note: 'Up to 43 inch', kg: 12, icon: 'television-simple', poses: [pose([1.05, 0.66, 0.14], { floor: true, top: false })] },
  { id: 'washer', name: 'Washing machine', one: 'washing machine', many: 'washing machines', note: 'Front or top load', kg: 65, icon: 'washing-machine', poses: [pose([0.6, 0.85, 0.6], { floor: true })] },
  { id: 'fridge', name: 'Fridge', one: 'fridge', many: 'fridges', note: 'Double door, kept upright', kg: 70, icon: 'fridge', poses: [pose([0.7, 1.65, 0.7], { floor: true, top: false })] },
  { id: 'sofa', name: 'Sofa', one: 'sofa', many: 'sofas', note: 'Three-seater', kg: 45, icon: 'couch', poses: [pose([2.0, 0.85, 0.85], { floor: true, top: false })] },
  {
    id: 'mattress', name: 'Mattress', one: 'mattress', many: 'mattresses', note: 'Queen size', kg: 25, icon: 'bed',
    poses: [pose([1.95, 0.2, 1.5]), pose([1.95, 1.5, 0.2], { floor: true, top: false, rx: Math.PI / 2 })],
  },
  { id: 'almirah', name: 'Steel almirah', one: 'almirah', many: 'almirahs', note: 'Two-door', kg: 75, icon: 'lockers', poses: [pose([0.9, 1.8, 0.5], { floor: true, top: false })] },
  { id: 'table', name: 'Dining table', one: 'dining table', many: 'dining tables', note: 'Four-seater', kg: 30, icon: 'table', poses: [pose([1.2, 0.75, 0.75], { floor: true, top: false })] },
  { id: 'chair', name: 'Chair', one: 'chair', many: 'chairs', note: 'Dining or plastic', kg: 6, icon: 'chair', poses: [pose([0.45, 0.85, 0.5], { top: false })] },
];
export const ITEM = Object.fromEntries(ITEMS.map((item) => [item.id, item]));

/** The most of any one item an order holds. */
export const MAX_EACH = 50;

/** Quick picks that fill the list in one tap. */
export const PRESETS = [
  { id: 'parcels', name: 'A few parcels', items: { parcel: 3 } },
  { id: 'shop', name: 'Shop restock', items: { carton: 8, waterCan: 6, sack: 4 } },
  { id: 'home', name: '1 BHK move', items: { fridge: 1, washer: 1, sofa: 1, mattress: 1, almirah: 1, tv: 1, table: 1, chair: 4, carton: 15, suitcase: 2 } },
];

/**
 * Each model's load space, measured on the 3D models, in the vehicle's own frame: x runs back (x0, the tailgate or
 * doors) to front (x1, the cab), z across, floor is the height of the load floor and height how tall a load may
 * stand. The open beds take a load taller than their sides, roped down; the truck's box stops at its roof.
 */
export const LOAD_SPACE = {
  bike: { x0: -0.875, x1: -0.465, z0: -0.205, z1: 0.205, floor: 0.894, height: 0.36 },
  trike: { x0: -1.5, x1: 0.04, z0: -0.64, z1: 0.64, floor: 0.66, height: 1.7 },
  mini: { x0: -1.84, x1: 0.3, z0: -0.68, z1: 0.68, floor: 0.74, height: 1.8 },
  truck: { x0: -2.93, x1: 1.27, z0: -0.98, z1: 0.98, floor: 0.96, height: 1.95 },
};

/** The items of an order one by one, in catalogue order. `counts` maps item id to how many. */
export function expandOrder(counts) {
  return ITEMS.flatMap((item) => Array.from({ length: counts[item.id] ?? 0 }, () => item));
}

export const orderCount = (counts) => ITEMS.reduce((n, item) => n + (counts[item.id] ?? 0), 0);
export const orderKg = (counts) => ITEMS.reduce((kg, item) => kg + (counts[item.id] ?? 0) * item.kg, 0);

/** A short, stable text for an order, like `fridge:1,carton:15`. Empty for no items. Used in links too. */
export function orderKey(counts) {
  return ITEMS.filter((item) => counts[item.id] > 0).map((item) => `${item.id}:${counts[item.id]}`).join(',');
}

/** Reads an order back from its key, keeping only known items and sensible counts. */
export function parseItems(text = '') {
  const counts = {};
  for (const part of String(text).split(',')) {
    const [id, n] = part.split(':');
    const count = Math.round(Number(n));
    if (ITEM[id] && count > 0) counts[id] = Math.min(MAX_EACH, count);
  }
  return counts;
}

/** Joins words the way a sentence does: a, b and c. */
export function joinList(words) {
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** An order in words: "1 fridge, 4 chairs and 15 cartons". */
export function describeItems(counts) {
  return joinList(ITEMS.filter((item) => counts[item.id] > 0).map((item) => `${counts[item.id]} ${counts[item.id] === 1 ? item.one : item.many}`));
}

/**
 * Some of an order's items in words, for what did not fit: "2 cartons and the sofa". With the whole order in
 * `of`, one of several alike reads "1 carton", not "the carton".
 */
export function describeSome(items, of = {}) {
  const n = {};
  for (const item of items) n[item.id] = (n[item.id] ?? 0) + 1;
  return joinList(ITEMS.filter((item) => n[item.id]).map((item) => {
    if (n[item.id] > 1) return `${n[item.id]} ${item.many}`;
    return (of[item.id] ?? 1) > 1 ? `1 ${item.one}` : `the ${item.one}`;
  }));
}

const EPS = 1e-6;
const volume = (item) => item.poses[0].size.reduce((a, b) => a * b, 1);

/**
 * Stacks the items into a load space. The floor is a grid of `cell`-sized squares, each holding how high the load
 * stands there. The items that must stand on the floor go first, then the rest, biggest first. Each goes where it
 * sits furthest forward and lowest, turned either way: on the floor, or on top of items that may bear a load and
 * hold up at least seven tenths of its base.
 *
 * Returns the items that fit, in loading order, each with its middle in the vehicle's frame, its turn, and
 * `support`, the indices in that list of the items it rests on. Also the items that did not fit.
 */
export function packLoad(items, space, cell = 0.05) {
  const nx = Math.floor((space.x1 - space.x0) / cell + EPS);
  const nz = Math.floor((space.z1 - space.z0) / cell + EPS);
  const height = new Float64Array(nx * nz);
  const owner = new Int32Array(nx * nz).fill(-1);
  const bears = new Uint8Array(nx * nz).fill(1); // the floor bears anything
  const rowMax = new Float64Array(nx * nz);
  const placed = [];
  const unplaced = [];

  const floorOnly = (item) => item.poses.every((p) => p.floor);
  const order = items.map((_, i) => i).sort((a, b) => {
    const A = items[a];
    const B = items[b];
    if (floorOnly(A) !== floorOnly(B)) return floorOnly(A) ? -1 : 1;
    return volume(B) - volume(A) || B.kg - A.kg || a - b;
  });

  // Held up well enough: every square at the top of the stack under it bears a load, and they cover 70% of its base.
  function supported(ix, iz, cw, cd, base) {
    if (base < EPS) return true;
    let held = 0;
    for (let k = 0; k < cw; k++) {
      for (let l = 0; l < cd; l++) {
        const c = (ix + k) * nz + iz + l;
        if (height[c] > base - 0.01) {
          if (!bears[c]) return false;
          held++;
        }
      }
    }
    return held >= 0.7 * cw * cd;
  }

  for (const i of order) {
    const item = items[i];
    let best = null;
    item.poses.forEach((p, poseIndex) => {
      const [w, h, d] = p.size;
      for (const turned of [false, true]) {
        if (turned && Math.abs(w - d) < EPS) continue; // a square base turned is the same base
        const fx = turned ? d : w;
        const fz = turned ? w : d;
        const cw = Math.ceil(fx / cell - EPS);
        const cd = Math.ceil(fz / cell - EPS);
        if (cw > nx || cd > nz || h > space.height + EPS) continue;
        // The highest square under each spot, as a sliding maximum: across first, then along.
        for (let ix = 0; ix < nx; ix++) {
          for (let iz = 0; iz + cd <= nz; iz++) {
            let m = 0;
            for (let l = 0; l < cd; l++) m = Math.max(m, height[ix * nz + iz + l]);
            rowMax[ix * nz + iz] = m;
          }
        }
        const spots = [];
        for (let ix = 0; ix + cw <= nx; ix++) {
          for (let iz = 0; iz + cd <= nz; iz++) {
            let base = 0;
            for (let k = 0; k < cw; k++) base = Math.max(base, rowMax[(ix + k) * nz + iz]);
            if (base + h > space.height + EPS || (p.floor && base > EPS)) continue;
            // Forward first, then low; a smaller footprint wins a tie, which stands a mattress on its edge.
            const score = (nx - ix - cw) * cell + 1.5 * base + 0.1 * fx * fz + iz * 1e-4;
            spots.push({ score, ix, iz, base });
          }
        }
        spots.sort((a, b) => a.score - b.score);
        for (const s of spots) {
          if (best && s.score >= best.score) break;
          if (supported(s.ix, s.iz, cw, cd, s.base)) {
            best = { ...s, cw, cd, fx, fz, h, turned, poseIndex, top: p.top };
            break;
          }
        }
      }
    });
    if (!best) {
      unplaced.push(i);
      continue;
    }
    const { ix, iz, cw, cd, base } = best;
    const support = new Set();
    for (let k = 0; k < cw; k++) {
      for (let l = 0; l < cd; l++) {
        const c = (ix + k) * nz + iz + l;
        if (base > EPS && height[c] > base - 0.01 && owner[c] >= 0) support.add(owner[c]);
        height[c] = base + best.h;
        owner[c] = placed.length;
        bears[c] = best.top ? 1 : 0;
      }
    }
    placed.push({
      index: i,
      id: item.id,
      pose: best.poseIndex,
      x: space.x0 + (ix + cw / 2) * cell,
      y: space.floor + base,
      z: space.z0 + (iz + cd / 2) * cell,
      ry: best.turned ? Math.PI / 2 : 0,
      fx: best.fx,
      fz: best.fz,
      h: best.h,
      support: [...support],
    });
  }
  return { placed, unplaced };
}

// Packing is quick, but the same order is asked about often (every render), so the answers are kept for a while.
const packed = new Map();

/**
 * How an order goes into one vehicle: its weight, whether that is within the vehicle's limit, where each item rides,
 * what did not fit in the space, and `fits` when all of it goes in within the weight limit.
 */
export function packFor(id, counts) {
  const key = `${id}|${orderKey(counts)}`;
  if (packed.has(key)) return packed.get(key);
  const items = expandOrder(counts);
  const kg = orderKg(counts);
  const fitsWeight = kg <= VEHICLES[id].maxKg;
  const { placed, unplaced } = packLoad(items, LOAD_SPACE[id]);
  const result = { id, kg, items, fitsWeight, placed, unplaced, fits: fitsWeight && items.length > 0 && unplaced.length === 0 };
  packed.set(key, result);
  if (packed.size > 80) packed.delete(packed.keys().next().value);
  return result;
}

/** The smallest vehicle that takes the whole order, or null when even the biggest cannot. */
export function recommend(counts) {
  if (!orderCount(counts)) return null;
  return ORDER.find((id) => packFor(id, counts).fits) ?? null;
}

/** A weight in words: 319 kg, 1 tonne, 1.25 tonnes. */
export function kgText(kg) {
  if (kg < 1000) return `${kg} kg`;
  const t = kg / 1000;
  return `${t.toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${t === 1 ? 'tonne' : 'tonnes'}`;
}

/**
 * Why an order will not go in a vehicle, as a sentence, or null when it will: what is left over when the space runs
 * out, or else how far over the weight limit it is.
 */
export function whyNot(id, counts) {
  const pack = packFor(id, counts);
  if (pack.fits || !pack.items.length) return null;
  const name = VEHICLES[id].name.toLowerCase();
  const left = pack.unplaced.length;
  if (left === pack.items.length) return left === 1 ? `It does not fit the ${name}` : `None of it fits the ${name}`;
  if (left) {
    const rest = pack.unplaced.map((i) => pack.items[i]);
    // Named when that stays short; counted when many kinds are left over.
    if (new Set(rest.map((item) => item.id)).size > 3) return `${left} of the ${pack.items.length} items do not fit the ${name}`;
    const what = describeSome(rest, counts);
    return `${what[0].toUpperCase()}${what.slice(1)} ${left === 1 ? 'does' : 'do'} not fit the ${name}`;
  }
  return `${kgText(pack.kg)} is over the ${name}'s ${kgText(VEHICLES[id].maxKg)} limit`;
}
