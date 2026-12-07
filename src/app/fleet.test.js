import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROAMERS, LOOPS, loopCorners, straightLoop, roamerAt, nearbyLoops } from './fleet.js';
import { lineKm } from './dispatch.js';

const center = { lat: 12.9716, lon: 77.5946 };
const kmBetween = (a, b) => lineKm([[a.lat, a.lon], [b.lat, b.lon]]);

test('every roamer drives a loop that exists, with a mix of vehicles', () => {
  for (const r of ROAMERS) assert.ok(r.loop >= 0 && r.loop < LOOPS && r.speed > 0 && r.offset >= 0 && r.offset < 1);
  assert.deepEqual(new Set(ROAMERS.map((r) => r.vehicle)), new Set(['bike', 'trike', 'mini', 'truck']));
});

test('loop corners stay near the place and are the same each time', () => {
  for (let i = 0; i < LOOPS; i++) {
    const corners = loopCorners(center, i);
    assert.equal(corners.length, 3);
    for (const c of corners) {
      const d = kmBetween(center, c);
      assert.ok(d > 0.19 && d < 0.56, `corner ${d} km out`);
    }
    assert.deepEqual(loopCorners(center, i), corners);
  }
});

test('a roamer goes round its loop and faces the way it drives', () => {
  // A square loop: north, then east, then south, then west.
  const line = [[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01], [0, 0]];
  const km = lineKm(line);
  const start = roamerAt(line, km, 0, 10, 0);
  assert.deepEqual(start.at, [0, 0]);
  assert.ok(Math.abs(start.heading) < 1, 'heads north first');
  const second = roamerAt(line, km, 0.3, 10, 0);
  assert.ok(Math.abs(second.heading - 90) < 1, 'then east');
  const lap = (km * 1000) / 10;
  const again = roamerAt(line, km, 0, 10, lap + 1);
  const once = roamerAt(line, km, 0, 10, 1);
  assert.ok(Math.abs(again.at[0] - once.at[0]) < 1e-9 && Math.abs(again.at[1] - once.at[1]) < 1e-9, 'comes round again');
});

test('loops fall back to straight lines when the roads cannot be fetched', async () => {
  const loops = await nearbyLoops({ lat: 13.01, lon: 77.61 }, async () => {
    throw new Error('offline');
  });
  assert.equal(loops.length, LOOPS);
  for (const [i, l] of loops.entries()) {
    assert.deepEqual(l.line, straightLoop(loopCorners({ lat: 13.01, lon: 77.61 }, i)));
    assert.ok(l.km > 0);
  }
});
