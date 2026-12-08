import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHASES, phaseAt, phaseStarts, seeded, demoDriver, demoStart, along, lineKm, minutesLeft, splitAt } from './dispatch.js';

test('a route splits at the vehicle into the part driven and the part ahead, meeting at the vehicle', () => {
  const line = [[0, 0], [0.01, 0], [0.02, 0], [0.03, 0]];
  const [driven, ahead] = splitAt(line, 0.5);
  assert.deepEqual(driven.at(-1), ahead[0]);
  assert.ok(Math.abs(driven.at(-1)[0] - 0.015) < 1e-9);
  assert.deepEqual(driven.slice(0, 2), [[0, 0], [0.01, 0]]);
  assert.deepEqual(ahead.slice(1), [[0.02, 0], [0.03, 0]]);
  assert.ok(Math.abs(lineKm(driven) + lineKm(ahead) - lineKm(line)) < 1e-9);
  assert.deepEqual(splitAt(line, 0), [[[0, 0]], line]);
  assert.deepEqual(splitAt(line, 1), [line, [[0.03, 0]]]);
});

test('a trip moves through the phases by the clock', () => {
  assert.equal(phaseAt(1000, 500).id, 'waiting');
  assert.equal(phaseAt(0, 0).id, 'finding');
  assert.equal(phaseAt(0, PHASES[0].ms / 2).progress, 0.5);
  assert.equal(phaseAt(0, PHASES[0].ms).id, 'enroute');
  const total = PHASES.slice(0, -1).reduce((s, p) => s + p.ms, 0);
  assert.equal(phaseAt(0, total - 1).id, PHASES.at(-2).id);
  assert.equal(phaseAt(0, total).id, 'delivered');
  assert.equal(phaseAt(0, total * 50).id, 'delivered');
});

test('phase start times add up', () => {
  const starts = phaseStarts(100);
  assert.equal(starts[0], 100);
  assert.equal(starts[1], 100 + PHASES[0].ms);
  assert.equal(starts.length, PHASES.length);
});

test('the same reference always gives the same demo driver', () => {
  assert.deepEqual(demoDriver('BHJ-7K2QX'), demoDriver('BHJ-7K2QX'));
  assert.notDeepEqual(demoDriver('BHJ-7K2QX'), demoDriver('BHJ-9P3MA'));
  const d = demoDriver('BHJ-7K2QX');
  assert.match(d.plate, /^KA \d{2} [A-Z]{2} \d{4}$/);
  assert.match(d.otp, /^\d{4}$/);
  assert.ok(Number(d.rating) >= 4.5 && Number(d.rating) <= 4.95);
});

test('seeded draws stay between 0 and 1', () => {
  const r = seeded('x');
  for (let i = 0; i < 200; i++) {
    const v = r();
    assert.ok(v >= 0 && v < 1);
  }
});

test('the driver starts a short drive from the pickup', () => {
  const pickup = { lat: 12.9716, lon: 77.5946 };
  const s = demoStart(pickup, 'BHJ-7K2QX');
  const km = lineKm([[pickup.lat, pickup.lon], [s.lat, s.lon]]);
  assert.ok(km >= 1.1 && km <= 2.5, `start is ${km} km away`);
});

test('a point along a line goes by distance', () => {
  const line = [[0, 0], [0, 1], [0, 3]];
  assert.deepEqual(along(line, 0), [0, 0]);
  assert.deepEqual(along(line, 1), [0, 3]);
  const mid = along(line, 0.5);
  assert.ok(Math.abs(mid[1] - 1.5) < 1e-9);
  assert.equal(along([], 0.5), null);
});

test('minutes left count down and never reach zero', () => {
  assert.equal(minutesLeft(30, 0), 30);
  assert.equal(minutesLeft(30, 0.5), 15);
  assert.equal(minutesLeft(30, 1), 1);
});
