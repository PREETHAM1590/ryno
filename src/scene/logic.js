// Pure rules for the cargo and the drive-off. No three.js here, so they can be tested with `node --test`.

/** Drive-off settings, in scene units. The truck leaves the bay and runs forward out to the drop point. */
export const DRIVE = { distance: 40, cruise: 5, brake: 3.5, ramp: 1.4 };

/**
 * Works out the order boxes go aboard: anything a box rests on goes in first, then the box, one gap apart.
 * Returns the boxes that move and the time each one waits before it starts moving.
 */
export function planLoad(support, gGoal, indices, gap = 0.14) {
  const goal = gGoal.slice();
  const moves = [];
  let wait = 0;
  const visit = (i) => {
    if (goal[i] === 1) return;
    for (const j of support[i]) visit(j);
    goal[i] = 1;
    moves.push({ index: i, wait });
    wait += gap;
  };
  for (const i of indices) visit(i);
  return moves;
}

/**
 * A box can be lifted if it is on the ground. A loaded box needs the door open, and nothing may rest on it.
 * `support[j]` lists the boxes under box j, so box j rests on box i when `support[j]` includes i.
 */
export function liftable(support, gGoal, bayOpen, i) {
  if (gGoal[i] === 0) return true;
  return bayOpen && !support.some((under, j) => under.includes(i) && gGoal[j] === 1);
}

/**
 * Why the vehicle cannot leave yet, or null when it can: 'empty' with nothing aboard, 'loading' while some boxes
 * are still on the ground, 'door' while the door is open. It leaves only full and shut.
 */
export function deliverBlock(gGoal, bayOpen) {
  if (!gGoal.some((g) => g === 1)) return 'empty';
  if (gGoal.some((g) => g === 0)) return 'loading';
  if (bayOpen) return 'door';
  return null;
}

/**
 * The point a share `t` (0 to 1) of the way along a route, measured by length. Points are [lat, lng].
 * Longitude is scaled by the cosine of the latitude, so east-west and north-south steps count the same.
 */
export function pointAlong(points, t) {
  if (points.length === 0) return null;
  if (points.length === 1) return points[0];
  const k = Math.cos((points[0][0] * Math.PI) / 180);
  const lengths = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const d = Math.hypot(points[i][0] - points[i - 1][0], (points[i][1] - points[i - 1][1]) * k);
    lengths.push(d);
    total += d;
  }
  let left = Math.min(Math.max(t, 0), 1) * total;
  for (let i = 0; i < lengths.length; i += 1) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const f = lengths[i] ? Math.min(left / lengths[i], 1) : 0;
      const [a, b] = [points[i], points[i + 1]];
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    left -= lengths[i];
  }
  return points[points.length - 1];
}

/** Length of a route of [lat, lng] points in km, along the ground. */
export function routeKm(points) {
  const rad = Math.PI / 180;
  let km = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const dLat = (b[0] - a[0]) * rad;
    const dLng = (b[1] - a[1]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
    km += 2 * 6371 * Math.asin(Math.sqrt(h));
  }
  return km;
}

/** Whole minutes to cover `km` at an average of `avgKmh`, rounded up, and never under 1 while there is road left. */
export function minutesLeft(km, avgKmh) {
  if (km <= 0.01) return 0;
  return Math.max(1, Math.ceil((km / avgKmh) * 60));
}

/** A clock time like 4:35 pm, `minutes` after `now`. */
export function clockAfter(now, minutes) {
  const t = new Date(now.getTime() + minutes * 60000);
  const h = t.getHours() % 12 || 12;
  return `${h}:${String(t.getMinutes()).padStart(2, '0')} ${t.getHours() < 12 ? 'am' : 'pm'}`;
}

/**
 * One step of the drive. `heading` is +1 to drive out to the drop point and -1 to come back to the bay.
 * The speed eases toward the most the truck can carry on, and never more than it can brake from in time to stop
 * at the end. A paused truck coasts to a stop and waits.
 */
export function stepDrive(s, dt, drive = DRIVE) {
  const remaining = Math.max(0, s.heading > 0 ? drive.distance - s.pos : s.pos);
  const cap = Math.min(drive.cruise, Math.sqrt(2 * drive.brake * remaining));
  const want = s.paused ? 0 : cap;
  const eased = Math.max(0, s.speed + (want - s.speed) * (1 - Math.exp(-dt * drive.ramp)));
  // A paused truck that has all but stopped stands still, rather than creeping on forever.
  const speed = s.paused && eased < 0.02 ? 0 : eased;
  const step = Math.min(speed * dt, remaining);
  const moved = s.pos + s.heading * step;
  const left = s.heading > 0 ? drive.distance - moved : moved;
  const arrived = s.heading !== 0 && left <= 0.05;
  const pos = arrived ? (s.heading > 0 ? drive.distance : 0) : moved;
  return { ...s, pos, speed: arrived ? 0 : speed, arrived };
}
