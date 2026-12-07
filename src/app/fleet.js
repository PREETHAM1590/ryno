// Vehicles driving around the map near the pickup, the way a delivery app shows the fleet close by.
// They are a demo, labelled as such where they show: each drives a loop of real roads near the place,
// fetched once from the route service, at its own speed and starting point.
import { along, lineKm, seeded } from './dispatch.js';

/** Who drives, on which loop, from how far round it, how fast (metres a second, sped up so it shows). */
export const ROAMERS = [
  { vehicle: 'bike', loop: 0, offset: 0.05, speed: 34 },
  { vehicle: 'mini', loop: 0, offset: 0.55, speed: 24 },
  { vehicle: 'trike', loop: 1, offset: 0.2, speed: 26 },
  { vehicle: 'bike', loop: 1, offset: 0.7, speed: 36 },
  { vehicle: 'truck', loop: 2, offset: 0.35, speed: 20 },
  { vehicle: 'trike', loop: 2, offset: 0.85, speed: 27 },
  { vehicle: 'mini', loop: 3, offset: 0.1, speed: 23 },
  { vehicle: 'bike', loop: 3, offset: 0.6, speed: 33 },
];
export const LOOPS = 4;

/** Three corners of loop `i` around `center`, 0.2 to 0.55 km out (in view at street zoom), the same each time. */
export function loopCorners(center, i) {
  const rand = seeded(`${center.lat.toFixed(3)},${center.lon.toFixed(3)}:${i}`);
  const start = (i / LOOPS) * Math.PI * 2 + rand() * 0.6;
  const kmLat = 1 / 110.57;
  const kmLon = 1 / (111.32 * Math.cos((center.lat * Math.PI) / 180));
  return [0, 1, 2].map((k) => {
    const a = start + k * 0.9 + rand() * 0.3;
    const r = 0.2 + rand() * 0.35;
    return { lat: center.lat + Math.sin(a) * r * kmLat, lon: center.lon + Math.cos(a) * r * kmLon };
  });
}

/** A loop as a closed line, when the route service cannot give the roads. */
export function straightLoop(corners) {
  return [...corners, corners[0]].map((p) => [p.lat, p.lon]);
}

/**
 * Where a roamer is `seconds` after the start, and the way it faces (degrees clockwise from north).
 * It goes round the loop and on round again.
 */
export function roamerAt(line, km, offset, speed, seconds) {
  const total = km * 1000;
  if (!(total > 0)) return { at: line[0], heading: 0 };
  const run = (offset * total + speed * seconds) % total;
  const t = run / total;
  const at = along(line, t);
  // The loop is closed, so the point 15 m ahead wraps round to the start.
  const ahead = along(line, (t + 15 / total) % 1);
  const east = (ahead[1] - at[1]) * Math.cos((at[0] * Math.PI) / 180);
  const north = ahead[0] - at[0];
  return { at, heading: east || north ? (Math.atan2(east, north) * 180) / Math.PI : 0 };
}

const cache = new Map();

/**
 * The loops near a place: [{ line, km }], real roads where the route service answers, straight lines where not.
 * `route(places)` is the road router (roadRouteThrough). Kept per place for the session.
 */
export function nearbyLoops(center, route) {
  const key = `${center.lat.toFixed(3)},${center.lon.toFixed(3)}`;
  if (!cache.has(key)) {
    const job = (async () => {
      const loops = [];
      for (let i = 0; i < LOOPS; i++) {
        const corners = loopCorners(center, i);
        let line = null;
        try {
          line = (await route([...corners, corners[0]])).line;
        } catch {}
        if (!line || line.length < 2) line = straightLoop(corners);
        loops.push({ line, km: lineKm(line) });
      }
      return loops;
    })();
    cache.set(key, job);
  }
  return cache.get(key);
}
