// Sample operating figures for the KPI section on the website. Not company results: every number here comes from a
// seeded generator that models a Bengaluru intra-city goods service, so the section has something realistic to show.
//
// Everything is worked out from one set of records: one per vehicle type, per service hour, per day. The headline
// figures, the utilisation by vehicle and the on-time trend are all sums over the same records, so they always agree.
// No DOM here, so it can be tested with `node --test`.

/** The fleet, as a small operator in Bengaluru might run it. Per vehicle type:
 *  vehicles   how many are attached to the platform
 *  trips      completed trips per logged-in vehicle on an ordinary weekday
 *  minutes    pickup to drop, door to door, outside the rush hours
 *  away       minutes a trip also takes beyond the drive itself: reaching the pickup, loading, unloading
 *  onTime     share of trips delivered within the promised window outside the rush hours */
export const FLEET = {
  bike: { name: 'Bike', vehicles: 120, trips: 7.4, minutes: 34, away: 22, onTime: 0.958 },
  trike: { name: '3-wheeler', vehicles: 60, trips: 4.6, minutes: 49, away: 38, onTime: 0.936 },
  mini: { name: 'Mini truck', vehicles: 45, trips: 3.4, minutes: 61, away: 52, onTime: 0.918 },
  truck: { name: '14 ft truck', vehicles: 15, trips: 1.7, minutes: 92, away: 85, onTime: 0.894 },
};
export const VEHICLES = Object.keys(FLEET);

/** Service hours: bookings run from 7 am to 10 pm. Each record covers the hour that starts at `hour`. */
export const FIRST_HOUR = 7;
export const LAST_HOUR = 21;
/** "Today" is the day so far: the sample is taken at 6 pm, so the hours from 7 am to 5 pm are complete. */
export const AS_OF_HOUR = 18;
/** Days of records kept: today, and the 60 full days before it (30 days, and the 30 before those). */
export const DAYS = 61;

/** Share of the day's bookings in each service hour: a morning peak for shop restocks, a lull after lunch,
 *  an evening peak for dispatch and house moves. */
const DEMAND = { 7: 0.35, 8: 0.6, 9: 0.85, 10: 1, 11: 1, 12: 0.95, 13: 0.8, 14: 0.78, 15: 0.85, 16: 0.95, 17: 1, 18: 0.9, 19: 0.7, 20: 0.5, 21: 0.3 };
const DEMAND_SUM = Object.values(DEMAND).reduce((a, b) => a + b, 0);
/** Share of the fleet logged in each hour. */
const LOGGED_IN = { 7: 0.5, 8: 0.68, 9: 0.8, 10: 0.86, 11: 0.88, 12: 0.86, 13: 0.82, 14: 0.8, 15: 0.82, 16: 0.86, 17: 0.88, 18: 0.84, 19: 0.74, 20: 0.6, 21: 0.45 };
/** Rush hours on Bengaluru roads: trips take longer and more of them miss the window. */
const RUSH = { 9: 1, 10: 0.7, 17: 0.8, 18: 1, 19: 0.6 };
/** Bookings by weekday, Sunday first: Sundays are quiet, Fridays busiest, Saturdays mostly house moves. */
const WEEKDAY = [0.62, 1, 1.02, 1.03, 1.04, 1.08, 0.86];

/** A small seeded random number generator (mulberry32): the same seed gives the same numbers every time. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A whole number of days since 1970 for a local calendar date, so a given date always gets the same figures. */
const dayNumber = (date) => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);

/**
 * The sample records, for the 61 days up to and including `today`, today only up to AS_OF_HOUR.
 * Each record: { daysAgo, date, hour, vehicle, deliveries, onTime, minutes, busyHours, onlineHours }
 * where minutes is the sum of all the trips' delivery times and the hours are vehicle-hours.
 */
export function sampleRecords(today = new Date()) {
  const records = [];
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (let daysAgo = 0; daysAgo < DAYS; daysAgo++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() - daysAgo);
    const n = dayNumber(date);
    const day = random(n * 7919);
    // A slow climb in bookings over the two months, a busier or quieter day now and then, and on about one day
    // in nine a bad one: heavy rain or a closed road, when trips run long and more miss their window.
    const growth = 1 + 0.0016 * (DAYS - daysAgo);
    const volume = WEEKDAY[date.getDay()] * growth * (0.94 + day() * 0.12);
    const bad = day() < 0.11 ? 0.5 + day() * 0.5 : 0;
    const attendance = (date.getDay() === 0 ? 0.72 : 1) * (0.95 + day() * 0.05);
    const lastHour = daysAgo === 0 ? AS_OF_HOUR - 1 : LAST_HOUR;
    for (let hour = FIRST_HOUR; hour <= lastHour; hour++) {
      const rush = RUSH[hour] ?? 0;
      VEHICLES.forEach((vehicle, v) => {
        const f = FLEET[vehicle];
        const rnd = random(n * 7919 + hour * 31 + v + 1);
        const online = f.vehicles * LOGGED_IN[hour] * attendance * (0.96 + rnd() * 0.08);
        const expected = f.vehicles * attendance * f.trips * (DEMAND[hour] / DEMAND_SUM) * volume;
        const deliveries = Math.max(0, Math.round(expected * (0.88 + rnd() * 0.24)));
        const slow = 1 + 0.18 * rush + 0.28 * bad;
        const minutesEach = f.minutes * slow * (0.95 + rnd() * 0.1);
        const late = (1 - f.onTime) * (1 + 1.1 * rush + 1.7 * bad) * (0.8 + rnd() * 0.4);
        const onTime = Math.min(deliveries, Math.round(deliveries * (1 - late)));
        const busy = Math.min(online * 0.97, (deliveries * (minutesEach + f.away)) / 60);
        records.push({
          daysAgo,
          date,
          hour,
          vehicle,
          deliveries,
          onTime,
          minutes: Math.round(deliveries * minutesEach),
          busyHours: Math.round(busy * 10) / 10,
          onlineHours: Math.round(online * 10) / 10,
        });
      });
    }
  }
  return records;
}

/** The periods the section can show. Each picks its records and the ones it is compared with. */
export const PERIODS = {
  today: {
    label: 'Today',
    range: 'Today, 7 am to 6 pm',
    against: 'vs yesterday by 6 pm',
    current: (r) => r.daysAgo === 0,
    previous: (r) => r.daysAgo === 1 && r.hour < AS_OF_HOUR,
    trendBy: 'hour',
  },
  week: {
    label: '7 days',
    range: 'The last 7 full days',
    against: 'vs the 7 days before',
    current: (r) => r.daysAgo >= 1 && r.daysAgo <= 7,
    previous: (r) => r.daysAgo >= 8 && r.daysAgo <= 14,
    trendBy: 'day',
  },
  month: {
    label: '30 days',
    range: 'The last 30 full days',
    against: 'vs the 30 days before',
    current: (r) => r.daysAgo >= 1 && r.daysAgo <= 30,
    previous: (r) => r.daysAgo >= 31 && r.daysAgo <= 60,
    trendBy: 'day',
  },
};

const round1 = (x) => Math.round(x * 10) / 10;

/** Adds up a set of records into the four headline figures. Rates are percentages to one decimal place, the
 *  delivery time whole minutes. With no deliveries the rates are null rather than a made-up zero. */
export function summarize(records) {
  let deliveries = 0, onTime = 0, minutes = 0, busy = 0, online = 0;
  for (const r of records) {
    deliveries += r.deliveries;
    onTime += r.onTime;
    minutes += r.minutes;
    busy += r.busyHours;
    online += r.onlineHours;
  }
  return {
    deliveries,
    onTimeRate: deliveries ? round1((onTime / deliveries) * 100) : null,
    avgMinutes: deliveries ? Math.round(minutes / deliveries) : null,
    utilisation: online ? round1((busy / online) * 100) : null,
    totals: { deliveries, onTime, minutes, busyHours: round1(busy), onlineHours: round1(online) },
  };
}

/** Utilisation, deliveries and vehicle-hours for each vehicle type, in fleet order. */
export function byVehicle(records) {
  return VEHICLES.map((id) => ({ id, name: FLEET[id].name, vehicles: FLEET[id].vehicles, ...summarize(records.filter((r) => r.vehicle === id)) }));
}

/** On-time rate per hour or per day, oldest first, each with the counts it was worked out from. */
export function onTimeTrend(records, by) {
  const buckets = new Map();
  for (const r of records) {
    const key = by === 'hour' ? r.hour : -r.daysAgo;
    const b = buckets.get(key) ?? { key, date: r.date, hour: by === 'hour' ? r.hour : null, deliveries: 0, onTime: 0 };
    b.deliveries += r.deliveries;
    b.onTime += r.onTime;
    buckets.set(key, b);
  }
  return [...buckets.values()]
    .sort((a, b) => a.key - b.key)
    .map((b) => ({ ...b, rate: b.deliveries ? round1((b.onTime / b.deliveries) * 100) : null }));
}

/** How a figure moved against the period before, worked out from the rounded figures shown, so the change always
 *  matches the two numbers a reader would compare. `better` says whether the move is good news: a shorter delivery
 *  time is, a lower on-time rate is not. */
export function changes(now, before) {
  const pct = before.deliveries ? round1(((now.deliveries - before.deliveries) / before.deliveries) * 100) : null;
  const diff = (a, b) => (a == null || b == null ? null : round1(a - b));
  const verdict = (d, higherIsBetter) => (d == null || d === 0 ? 'same' : (d > 0) === higherIsBetter ? 'better' : 'worse');
  const onTime = diff(now.onTimeRate, before.onTimeRate);
  const minutes = diff(now.avgMinutes, before.avgMinutes);
  const utilisation = diff(now.utilisation, before.utilisation);
  return {
    deliveries: { value: pct, unit: '%', better: verdict(pct, true) },
    onTimeRate: { value: onTime, unit: 'pts', better: verdict(onTime, true) },
    avgMinutes: { value: minutes, unit: 'min', better: verdict(minutes, false) },
    utilisation: { value: utilisation, unit: 'pts', better: verdict(utilisation, true) },
  };
}

/** Everything the section shows for one period. */
export function snapshot(records, period) {
  const p = PERIODS[period];
  if (!p) throw new Error(`No period called ${period}`);
  const current = records.filter(p.current);
  const now = summarize(current);
  const before = summarize(records.filter(p.previous));
  return {
    period,
    ...p,
    now,
    before,
    change: changes(now, before),
    fleet: byVehicle(current),
    trend: onTimeTrend(current, p.trendBy),
  };
}
