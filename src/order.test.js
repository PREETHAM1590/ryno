import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ITEMS, ITEM, PRESETS, LOAD_SPACE, MAX_EACH, expandOrder, orderKg, orderCount, orderKey, parseItems, describeItems, describeSome,
  packLoad, packFor, recommend, whyNot,
} from './order.js';

const preset = (id) => PRESETS.find((p) => p.id === id).items;

/** Checks a packing the way a loader would: in the space, nothing through anything, nothing floating. */
function checkPacking(items, space, { placed }) {
  const boxes = placed.map((p) => {
    const item = items[p.index];
    const ps = item.poses[p.pose];
    return {
      p,
      ps,
      x0: p.x - p.fx / 2, x1: p.x + p.fx / 2,
      z0: p.z - p.fz / 2, z1: p.z + p.fz / 2,
      y0: p.y - space.floor, y1: p.y - space.floor + p.h,
    };
  });
  const e = 1e-6;
  for (const b of boxes) {
    assert.ok(b.x0 >= space.x0 - e && b.x1 <= space.x1 + e, `${b.p.id} inside along the length`);
    assert.ok(b.z0 >= space.z0 - e && b.z1 <= space.z1 + e, `${b.p.id} inside across`);
    assert.ok(b.y1 <= space.height + e, `${b.p.id} under the height limit`);
    if (b.ps.floor) assert.ok(b.y0 < e, `${b.p.id} stands on the floor`);
    if (b.y0 > e) {
      assert.ok(b.p.support.length > 0, `${b.p.id} up off the floor rests on something`);
      for (const j of b.p.support) {
        const s = boxes[j];
        assert.ok(Math.abs(s.y1 - b.y0) < 0.011, `${b.p.id} sits on the top of ${s.p.id}`);
        assert.ok(s.ps.top, `${s.p.id} may bear a load`);
        assert.ok(s.x0 < b.x1 && b.x0 < s.x1 && s.z0 < b.z1 && b.z0 < s.z1, `${b.p.id} is over ${s.p.id}`);
      }
    } else assert.equal(b.p.support.length, 0, `${b.p.id} on the floor rests on nothing`);
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlap = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > e
        && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > e
        && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > e;
      assert.ok(!overlap, `${a.p.id} and ${b.p.id} do not pass through each other`);
    }
  }
  // Loading order: whatever an item rests on is earlier in the list.
  placed.forEach((p, i) => p.support.forEach((j) => assert.ok(j < i, 'supports load first')));
}

test('every item is a real size and weight, and fits the 14 ft truck on its own', () => {
  for (const item of ITEMS) {
    assert.ok(item.kg > 0 && item.poses.length > 0, `${item.id} has a weight and a pose`);
    assert.ok(packFor('truck', { [item.id]: 1 }).fits, `${item.id} fits the truck`);
  }
});

test('packings stay inside the load space, never overlap and never float', () => {
  const orders = [
    ['truck', preset('home')],
    ['trike', preset('shop')],
    ['truck', { carton: 40 }],
    ['mini', { carton: 6, sack: 6, chair: 4, tv: 1, suitcase: 2 }],
    ['mini', { mattress: 1, sofa: 1, carton: 4 }],
    ['bike', { parcel: 3 }],
  ];
  for (const [id, counts] of orders) {
    const items = expandOrder(counts);
    checkPacking(items, LOAD_SPACE[id], packLoad(items, LOAD_SPACE[id]));
  }
});

test('random orders pack soundly too', () => {
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let run = 0; run < 25; run++) {
    const counts = {};
    for (const item of ITEMS) if (rand() < 0.4) counts[item.id] = 1 + Math.floor(rand() * 5);
    for (const id of ['trike', 'mini', 'truck']) {
      const items = expandOrder(counts);
      checkPacking(items, LOAD_SPACE[id], packLoad(items, LOAD_SPACE[id]));
    }
  }
});

test('the smallest vehicle that takes it all is chosen', () => {
  assert.equal(recommend({ parcel: 3 }), 'bike', 'three parcels stack in the bike box');
  assert.equal(recommend({ parcel: 4 }), 'trike', 'a fourth does not');
  assert.equal(recommend({ carton: 1 }), 'trike', 'a carton is too big for the bike box');
  assert.equal(recommend(preset('shop')), 'trike', 'a shop restock goes on a 3-wheeler');
  assert.equal(recommend({ fridge: 1 }), 'trike', 'a fridge stands on a 3-wheeler');
  assert.equal(recommend({ sofa: 1 }), 'mini', 'a 2 m sofa is longer than the 3-wheeler deck');
  assert.equal(recommend({ mattress: 1 }), 'mini', 'a queen mattress needs the pickup, on its edge');
  assert.equal(recommend(preset('home')), 'truck', 'a 1 BHK takes the truck');
  assert.equal(recommend({}), null, 'no items, no vehicle');
});

test('weight limits count as well as space', () => {
  assert.equal(recommend({ sack: 20 }), 'trike', '500 kg is just within the 3-wheeler limit');
  assert.equal(recommend({ sack: 21 }), 'mini', '525 kg is over it');
  assert.equal(recommend({ sack: 30 }), 'mini', '750 kg is the pickup limit');
  assert.equal(recommend({ sack: 31 }), 'truck', 'one more bag goes over it');
  assert.equal(packFor('trike', { sack: 30 }).fitsWeight, false);
});

test('too much for one truck says so, and lists what is left', () => {
  const home = preset('home');
  const triple = Object.fromEntries(Object.entries(home).map(([id, n]) => [id, Math.min(MAX_EACH, n * 3)]));
  assert.equal(recommend(triple), null);
  const truck = packFor('truck', triple);
  assert.ok(truck.unplaced.length > 0);
  assert.match(describeSome(truck.unplaced.map((i) => truck.items[i])), /\w/);
});

test('what does not fit is said in a sentence', () => {
  assert.equal(whyNot('trike', { fridge: 1 }), null, 'it fits');
  assert.equal(whyNot('trike', { sofa: 1 }), 'It does not fit the 3-wheeler');
  assert.equal(whyNot('bike', { carton: 2 }), 'None of it fits the bike');
  assert.equal(whyNot('bike', { parcel: 4 }), '1 small parcel does not fit the bike');
  assert.equal(whyNot('trike', { sofa: 1, carton: 2 }), 'The sofa does not fit the 3-wheeler');
  assert.equal(whyNot('trike', { sack: 21 }), "525 kg is over the 3-wheeler's 500 kg limit");
  assert.equal(whyNot('mini', { sack: 40 }), "1 tonne is over the mini truck's 750 kg limit");
  assert.equal(whyNot('trike', {}), null, 'no items, nothing to say');
  assert.match(whyNot('trike', preset('home')), /^\d+ of the 28 items do not fit the 3-wheeler$/, 'many kinds left over are counted');
});

test('packing a big order is quick', () => {
  const counts = { ...preset('home'), carton: 40 };
  const start = performance.now();
  packLoad(expandOrder(counts), LOAD_SPACE.truck);
  assert.ok(performance.now() - start < 250, 'under a quarter of a second');
});

test('orders count, weigh, read back from a link and read as a sentence', () => {
  const counts = { fridge: 1, chair: 4, carton: 15 };
  assert.equal(orderCount(counts), 20);
  assert.equal(orderKg(counts), 70 + 24 + 225);
  assert.equal(orderKey(counts), 'carton:15,fridge:1,chair:4');
  assert.deepEqual(parseItems(orderKey(counts)), { carton: 15, fridge: 1, chair: 4 });
  assert.deepEqual(parseItems('fridge:2,rocket:1,chair:-3,carton:999'), { fridge: 2, carton: MAX_EACH }, 'unknown and silly counts are dropped');
  assert.equal(describeItems(counts), '15 cartons, 1 fridge and 4 chairs');
  assert.equal(describeSome([ITEM.sofa, ITEM.carton, ITEM.carton]), '2 cartons and the sofa');
});
