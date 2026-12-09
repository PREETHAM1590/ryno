import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sampleRecords, summarize, byVehicle, onTimeTrend, changes, snapshot, PERIODS, VEHICLES, FLEET, DAYS, AS_OF_HOUR, FIRST_HOUR,
} from './kpis.js';

const TODAY = new Date(2026, 11, 9); // a Wednesday
const records = sampleRecords(TODAY);
const periods = Object.keys(PERIODS);

test('the same date always gives the same sample figures', () => {
  assert.deepEqual(sampleRecords(new Date(2026, 11, 9, 15, 30)), records);
});

test('there is a record for every vehicle in every service hour, and today stops at the hour the sample is taken', () => {
  const today = records.filter((r) => r.daysAgo === 0);
  assert.equal(today.length, (AS_OF_HOUR - FIRST_HOUR) * VEHICLES.length);
  assert.ok(today.every((r) => r.hour < AS_OF_HOUR));
  assert.equal(new Set(records.map((r) => r.daysAgo)).size, DAYS);
});

test('every record is possible: no more on time than delivered, never busier than logged in', () => {
  for (const r of records) {
    assert.ok(Number.isInteger(r.deliveries) && r.deliveries >= 0);
    assert.ok(r.onTime >= 0 && r.onTime <= r.deliveries);
    assert.ok(r.busyHours <= r.onlineHours);
  }
});

test('summarize adds the records up into the four headline figures', () => {
  const s = summarize([
    { deliveries: 10, onTime: 9, minutes: 400, busyHours: 6, onlineHours: 10 },
    { deliveries: 30, onTime: 27, minutes: 1400, busyHours: 9, onlineHours: 10 },
  ]);
  assert.equal(s.deliveries, 40);
  assert.equal(s.onTimeRate, 90);
  assert.equal(s.avgMinutes, 45);
  assert.equal(s.utilisation, 75);
});

test('with no deliveries the rates are missing, not zero', () => {
  const s = summarize([]);
  assert.equal(s.deliveries, 0);
  assert.equal(s.onTimeRate, null);
  assert.equal(s.avgMinutes, null);
  assert.equal(s.utilisation, null);
});

for (const period of periods) {
  test(`${period}: the vehicle breakdown adds up to the headline figures`, () => {
    const s = snapshot(records, period);
    assert.deepEqual(s.fleet.map((v) => v.id), VEHICLES);
    assert.equal(s.fleet.reduce((a, v) => a + v.deliveries, 0), s.now.deliveries);
    // Fleet utilisation is all busy hours over all logged-in hours, so it sits between the vehicles' own figures
    // and matches their average weighted by hours logged in.
    const online = s.fleet.reduce((a, v) => a + v.totals.onlineHours, 0);
    const weighted = s.fleet.reduce((a, v) => a + (v.totals.busyHours / v.totals.onlineHours) * v.totals.onlineHours, 0) / online;
    assert.ok(Math.abs(weighted * 100 - s.now.utilisation) <= 0.06);
    const each = s.fleet.map((v) => v.utilisation);
    assert.ok(s.now.utilisation >= Math.min(...each) && s.now.utilisation <= Math.max(...each));
  });

  test(`${period}: the on-time trend adds up to the headline on-time rate and deliveries`, () => {
    const s = snapshot(records, period);
    const delivered = s.trend.reduce((a, b) => a + b.deliveries, 0);
    const onTime = s.trend.reduce((a, b) => a + b.onTime, 0);
    assert.equal(delivered, s.now.deliveries);
    assert.equal(Math.round((onTime / delivered) * 1000) / 10, s.now.onTimeRate);
  });
}

test('the trend has one point per hour today, and one per day over 7 and 30 days, oldest first', () => {
  const today = snapshot(records, 'today').trend;
  assert.deepEqual(today.map((b) => b.hour), Array.from({ length: AS_OF_HOUR - FIRST_HOUR }, (_, i) => FIRST_HOUR + i));
  for (const [period, days] of [['week', 7], ['month', 30]]) {
    const trend = snapshot(records, period).trend;
    assert.equal(trend.length, days);
    assert.ok(trend.every((b, i) => i === 0 || b.date > trend[i - 1].date));
    assert.equal(trend.at(-1).date.getDate(), 8); // yesterday: the periods count full days
  }
});

test('each period is compared with one of the same length just before it', () => {
  const span = (filter) => new Set(records.filter(filter).map((r) => r.daysAgo));
  assert.deepEqual([...span(PERIODS.week.current)].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual([...span(PERIODS.week.previous)].sort((a, b) => a - b), [8, 9, 10, 11, 12, 13, 14]);
  assert.equal(span(PERIODS.month.current).size, 30);
  assert.equal(span(PERIODS.month.previous).size, 30);
  // Today so far is compared with yesterday over the same hours, not with all of yesterday.
  const yesterday = records.filter(PERIODS.today.previous);
  assert.ok(yesterday.every((r) => r.daysAgo === 1 && r.hour < AS_OF_HOUR));
  assert.equal(yesterday.length, records.filter(PERIODS.today.current).length);
});

test('changes are worked out from the figures as shown, and say whether the move is good news', () => {
  const now = { deliveries: 1100, onTimeRate: 93.4, avgMinutes: 44, utilisation: 64.2 };
  const before = { deliveries: 1000, onTimeRate: 94.1, avgMinutes: 46, utilisation: 64.2 };
  const c = changes(now, before);
  assert.deepEqual(c.deliveries, { value: 10, unit: '%', better: 'better' });
  assert.deepEqual(c.onTimeRate, { value: -0.7, unit: 'pts', better: 'worse' });
  assert.deepEqual(c.avgMinutes, { value: -2, unit: 'min', better: 'better' }); // shorter trips are good news
  assert.deepEqual(c.utilisation, { value: 0, unit: 'pts', better: 'same' });
});

test('a change against a period with nothing in it is missing, not infinite', () => {
  const c = changes(summarize(records.filter((r) => r.daysAgo === 1)), summarize([]));
  assert.equal(c.deliveries.value, null);
  assert.equal(c.onTimeRate.value, null);
  assert.equal(c.onTimeRate.better, 'same');
});

test('the sample stays in a realistic range for an intra-city goods service', () => {
  for (const period of periods) {
    const { now, fleet } = snapshot(records, period);
    assert.ok(now.onTimeRate > 85 && now.onTimeRate < 98, `${period} on time ${now.onTimeRate}`);
    assert.ok(now.avgMinutes > 30 && now.avgMinutes < 70, `${period} minutes ${now.avgMinutes}`);
    assert.ok(now.utilisation > 45 && now.utilisation < 85, `${period} utilisation ${now.utilisation}`);
    // Bigger vehicles take longer per trip and do fewer of them.
    for (let i = 1; i < fleet.length; i++) {
      assert.ok(fleet[i].avgMinutes > fleet[i - 1].avgMinutes);
      assert.ok(fleet[i].deliveries / FLEET[fleet[i].id].vehicles < fleet[i - 1].deliveries / FLEET[fleet[i - 1].id].vehicles);
    }
  }
  const perDay = snapshot(records, 'month').now.deliveries / 30;
  assert.ok(perDay > 800 && perDay < 2000, `deliveries a day ${perDay}`);
});

test('an unknown period is refused', () => {
  assert.throws(() => snapshot(records, 'year'), /No period/);
});

test('byVehicle and onTimeTrend handle an empty set', () => {
  assert.ok(byVehicle([]).every((v) => v.deliveries === 0 && v.utilisation === null));
  assert.deepEqual(onTimeTrend([], 'day'), []);
});
