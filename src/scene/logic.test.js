import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRIVE, clockAfter, deliverBlock, liftable, minutesLeft, planLoad, pointAlong, routeKm, stepDrive } from './logic.js';
import { existsSync, statSync } from 'node:fs';
import { CLIP_KINDS, VOICES } from '../sound.js';

// Box 0 is on the floor, box 1 rests on 0, box 2 rests on 1.
const support = [[], [0], [1]];

test('planLoad puts the supports aboard before the box that rests on them', () => {
  const moves = planLoad(support, [0, 0, 0], [2], 0.1);
  assert.deepEqual(moves.map((m) => m.index), [0, 1, 2]);
});

test('planLoad waits one gap between boxes and skips boxes already aboard', () => {
  const moves = planLoad(support, [1, 0, 0], [2], 0.1);
  assert.deepEqual(moves.map((m) => m.index), [1, 2]);
  assert.ok(Math.abs(moves[0].wait - 0) < 1e-9);
  assert.ok(Math.abs(moves[1].wait - 0.1) < 1e-9);
});

test('planLoad returns nothing when every box is already aboard', () => {
  assert.deepEqual(planLoad(support, [1, 1, 1], [0, 1, 2]), []);
});

test('a box on the ground can always be lifted', () => {
  assert.equal(liftable(support, [0, 0, 0], false, 0), true);
  assert.equal(liftable(support, [0, 0, 0], true, 2), true);
});

test('a loaded box needs the door open', () => {
  assert.equal(liftable(support, [1, 1, 1], false, 2), false);
  assert.equal(liftable(support, [1, 1, 1], true, 2), true);
});

test('a loaded box with a box resting on it cannot be lifted', () => {
  assert.equal(liftable(support, [1, 1, 1], true, 0), false);
  assert.equal(liftable(support, [1, 1, 1], true, 1), false);
});

test('the vehicle leaves only when every box is aboard and the door is shut', () => {
  assert.equal(deliverBlock([0, 0, 0], false), 'empty');
  assert.equal(deliverBlock([1, 1, 0], false), 'loading');
  assert.equal(deliverBlock([1, 1, 1], true), 'door');
  assert.equal(deliverBlock([1, 1, 1], false), null);
});

test('loading the rest puts every box left on the ground aboard, supports first', () => {
  // Boxes 0 and 2 are in by hand; the quick fill loads the rest, 1 before 2's top box 3 would need it.
  const stack = [[], [0], [], [1, 2]];
  const goal = [1, 0, 1, 0];
  const rest = goal.flatMap((g, i) => (g === 0 ? [i] : []));
  assert.deepEqual(planLoad(stack, goal, rest).map((m) => m.index), [1, 3]);
});

function run(s, seconds, drive = DRIVE) {
  let state = s;
  const dt = 1 / 60;
  let frames = 0;
  while (frames < seconds * 60 && !state.arrived) {
    state = stepDrive(state, dt, drive);
    frames += 1;
  }
  return { state, seconds: frames / 60 };
}

test('the truck drives out, arrives at the drop point and stops there', () => {
  const { state, seconds } = run({ pos: 0, speed: 0, heading: 1, paused: false }, 60);
  assert.equal(state.arrived, true);
  assert.equal(state.pos, DRIVE.distance);
  assert.equal(state.speed, 0);
  assert.ok(seconds < 20, `arrived in ${seconds}s`);
});

test('the speed never goes above the cruise speed', () => {
  let s = { pos: 0, speed: 0, heading: 1, paused: false };
  for (let i = 0; i < 1200 && !s.arrived; i += 1) {
    s = stepDrive(s, 1 / 60);
    assert.ok(s.speed <= DRIVE.cruise + 1e-9);
  }
});

test('a paused truck stops and does not move while paused', () => {
  let s = { pos: 10, speed: DRIVE.cruise, heading: 1, paused: true };
  for (let i = 0; i < 600; i += 1) s = stepDrive(s, 1 / 60);
  const held = s.pos;
  assert.ok(s.speed < 0.01);
  for (let i = 0; i < 120; i += 1) s = stepDrive(s, 1 / 60);
  assert.ok(Math.abs(s.pos - held) < 1e-6);
});

const near = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

test('pointAlong starts and ends on the route ends, and clamps outside 0 to 1', () => {
  const line = [[12.9, 77.6], [12.95, 77.6], [12.95, 77.65]];
  assert.ok(near(pointAlong(line, 0), line[0]));
  assert.ok(near(pointAlong(line, 1), line[2]));
  assert.ok(near(pointAlong(line, -1), line[0]));
  assert.ok(near(pointAlong(line, 2), line[2]));
});

test('pointAlong measures by length, so halfway on two equal legs is the corner', () => {
  // Two legs of the same ground length: north 0.05 degrees, then east 0.05 / cos(lat) degrees.
  const lat = 12.9;
  const east = 0.05 / Math.cos((lat * Math.PI) / 180);
  const line = [[lat, 77.6], [lat + 0.05, 77.6], [lat + 0.05, 77.6 + east]];
  const mid = pointAlong(line, 0.5);
  assert.ok(Math.abs(mid[0] - (lat + 0.05)) < 1e-3 && Math.abs(mid[1] - 77.6) < 1e-3, `got ${mid}`);
});

test('routeKm measures along the ground: 0.1 degrees of latitude is about 11.1 km', () => {
  assert.ok(Math.abs(routeKm([[12.9, 77.6], [13.0, 77.6]]) - 11.12) < 0.05);
  assert.equal(routeKm([[12.9, 77.6]]), 0);
});

test('the arrival estimate rounds up and reaches zero only on arrival', () => {
  assert.equal(minutesLeft(10, 20), 30);
  assert.equal(minutesLeft(0.05, 20), 1);
  assert.equal(minutesLeft(0, 20), 0);
  assert.ok(minutesLeft(6, 16) > minutesLeft(6, 22), 'a slower vehicle takes longer');
});

test('the arrival clock reads like a phone, across noon and the hour', () => {
  assert.equal(clockAfter(new Date(2026, 11, 6, 11, 50), 14), '12:04 pm');
  assert.equal(clockAfter(new Date(2026, 11, 6, 9, 5), 0), '9:05 am');
  assert.equal(clockAfter(new Date(2026, 11, 6, 23, 55), 10), '12:05 am');
});

test('every vehicle has an engine voice and a horn', () => {
  for (const id of ['bike', 'trike', 'mini', 'truck']) {
    const v = VOICES[id];
    assert.ok(v, `${id} has a voice`);
    assert.ok(v.low[0] > 0 && v.low[0] < v.low[1], `${id} engine note rises with speed`);
    assert.ok(v.filter[0] < v.filter[1], `${id} gets brighter with speed`);
    assert.ok(v.horn.notes.length > 0 && v.horn.notes.every((hz) => hz > 0), `${id} has horn notes`);
    assert.ok(v.crank > 0, `${id} cranks before it starts`);
    // Small speakers barely play under ~150 Hz: the starter and the engine's second voice must sit above that.
    assert.ok(v.crankHz >= 400, `${id} starter is audible on a phone`);
    assert.ok(v.low[0] * 2 >= 80 && v.filter[0] >= 500, `${id} engine is audible on a phone`);
  }
});

test('every vehicle has its recorded start, ride and horn, and they are credited', () => {
  for (const id of Object.keys(VOICES)) {
    for (const kind of CLIP_KINDS) {
      const file = new URL(`../../public/sounds/${id}-${kind}.mp3`, import.meta.url);
      assert.ok(existsSync(file), `${id}-${kind}.mp3 is there`);
      assert.ok(statSync(file).size > 2000, `${id}-${kind}.mp3 is not empty`);
    }
  }
  assert.ok(existsSync(new URL('../../public/sounds/CREDITS.txt', import.meta.url)), 'the sources are credited');
});

test('bigger vehicles have deeper engines and horns', () => {
  const order = ['bike', 'trike', 'mini', 'truck'];
  for (let i = 1; i < order.length; i += 1) {
    assert.ok(VOICES[order[i]].low[0] < VOICES[order[i - 1]].low[0], `${order[i]} idles lower than ${order[i - 1]}`);
    assert.ok(Math.min(...VOICES[order[i]].horn.notes) < Math.min(...VOICES[order[i - 1]].horn.notes), `${order[i]} horn is deeper`);
  }
});

test('the truck comes back to the bay when it is sent home', () => {
  const { state } = run({ pos: DRIVE.distance, speed: 0, heading: -1, paused: false }, 60);
  assert.equal(state.arrived, true);
  assert.equal(state.pos, 0);
});
