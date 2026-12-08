// A trip's life after booking: finding a driver, the drive to the pickup, loading, the drive to the drop, delivery.
//
// There is no dispatch system behind this build, so the driver and the drive are a demo, worked out from the trip
// itself: the same booking always gets the same demo driver, and where the trip is follows from the clock alone,
// so it carries on correctly after the app is closed and opened again. The demo runs faster than a real trip.
// To go live, replace demoDriver/phaseAt with what the dispatch server reports. No DOM here.

export const PHASES = [
  { id: 'finding', ms: 8000, title: 'Finding a driver near you', short: 'Finding a driver' },
  { id: 'enroute', ms: 24000, title: 'Driver is on the way to the pickup', short: 'Driver on the way' },
  { id: 'arrived', ms: 9000, title: 'Driver has arrived at the pickup', short: 'At the pickup' },
  { id: 'loading', ms: 9000, title: 'Loading your goods', short: 'Loading' },
  { id: 'transit', ms: 40000, title: 'On the way to the drop', short: 'On the way to the drop' },
  { id: 'reached', ms: 9000, title: 'Handover at the drop', short: 'Handover' },
  { id: 'pay', ms: 9000, title: 'Pay the driver', short: 'Paid' },
  { id: 'delivered', ms: Infinity, title: 'Delivered', short: 'Delivered' },
];

export const phaseIndex = (id) => PHASES.findIndex((p) => p.id === id);

/** Where a trip that started at `startAt` is at `now`: the phase, its index and how far through it, 0 to 1. */
export function phaseAt(startAt, now = Date.now()) {
  if (!Number.isFinite(startAt) || now < startAt) return { index: -1, id: 'waiting', progress: 0, phase: null };
  let t = now - startAt;
  for (let i = 0; i < PHASES.length; i++) {
    const p = PHASES[i];
    if (t < p.ms) return { index: i, id: p.id, progress: p.ms === Infinity ? 1 : t / p.ms, phase: p };
    t -= p.ms;
  }
  return { index: PHASES.length - 1, id: 'delivered', progress: 1, phase: PHASES.at(-1) };
}

/** When each phase begins, for the timeline. */
export function phaseStarts(startAt) {
  let t = startAt;
  return PHASES.map((p) => {
    const at = t;
    t += p.ms;
    return at;
  });
}

/** A small seeded random source (mulberry32 over an FNV hash of the text), so a reference always gives the same draws. */
export function seeded(text) {
  let h = 2166136261;
  for (const c of String(text)) {
    h ^= c.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Ravi', 'Manjunath', 'Suresh', 'Imran', 'Prakash', 'Naveen', 'Arjun', 'Santosh', 'Venkatesh', 'Farhan', 'Ramesh', 'Kiran'];
const LAST = ['K', 'S', 'R', 'M', 'N', 'B', 'P', 'H'];
const PLATE_LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';

/** The demo driver for a booking: name, plate, rating, trips done and the 4-digit code to start the trip. */
export function demoDriver(ref) {
  const r = seeded(ref);
  const pick = (list) => list[Math.floor(r() * list.length)];
  const first = pick(FIRST);
  const last = pick(LAST);
  const district = String(1 + Math.floor(r() * 53)).padStart(2, '0');
  const series = pick(PLATE_LETTERS) + pick(PLATE_LETTERS);
  const number = String(1000 + Math.floor(r() * 9000));
  return {
    name: `${first} ${last}`,
    initials: first[0] + last,
    plate: `KA ${district} ${series} ${number}`,
    rating: (4.5 + r() * 0.45).toFixed(1),
    trips: 200 + Math.floor(r() * 2800),
    otp: String(Math.floor(r() * 10000)).padStart(4, '0'),
  };
}

/** Where the demo driver starts: 1.2 to 2.4 km from the pickup, in a direction set by the reference. */
export function demoStart(pickup, ref) {
  const r = seeded(`${ref}:start`);
  const angle = r() * Math.PI * 2;
  const km = 1.2 + r() * 1.2;
  const lat = pickup.lat + (km / 111) * Math.cos(angle);
  const lon = pickup.lon + (km / (111 * Math.cos((pickup.lat * Math.PI) / 180))) * Math.sin(angle);
  return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
}

const segKm = ([a, b], [c, d]) => {
  const x = (d - b) * Math.cos((((a + c) / 2) * Math.PI) / 180);
  return Math.hypot(c - a, x) * 111.32;
};

/** Length of a [lat, lon] line in km. */
export function lineKm(line) {
  let km = 0;
  for (let i = 1; i < (line?.length ?? 0); i++) km += segKm(line[i - 1], line[i]);
  return km;
}

/** The point a fraction t (0 to 1) of the way along a line, by distance. */
export function along(line, t) {
  if (!line?.length) return null;
  if (line.length === 1 || t <= 0) return line[0];
  if (t >= 1) return line.at(-1);
  const goal = lineKm(line) * t;
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const seg = segKm(line[i - 1], line[i]);
    if (run + seg >= goal) {
      const f = seg ? (goal - run) / seg : 0;
      const [a, b] = line[i - 1];
      const [c, d] = line[i];
      return [a + (c - a) * f, b + (d - b) * f];
    }
    run += seg;
  }
  return line.at(-1);
}

/**
 * The line cut where the vehicle is, `t` of the way along: [driven, ahead]. Both include the cut point, so
 * drawn together they meet with no gap.
 */
export function splitAt(line, t) {
  if (!line?.length) return [[], []];
  const at = along(line, t);
  if (t <= 0) return [[line[0]], line.slice()];
  if (t >= 1) return [line.slice(), [line.at(-1)]];
  const goal = lineKm(line) * t;
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    run += segKm(line[i - 1], line[i]);
    if (run >= goal) return [[...line.slice(0, i), at], [at, ...line.slice(i)]];
  }
  return [line.slice(), [line.at(-1)]];
}

/** Minutes left on a stretch that takes `minutes` in all, `progress` of the way through, never under 1. */
export const minutesLeft = (minutes, progress) => Math.max(1, Math.round(minutes * (1 - progress)));
