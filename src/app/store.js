// What the app keeps on the phone: booked trips, the visitor's name and number, and recently used places.
// Everything is read defensively, so a damaged or old entry is skipped instead of breaking the app. No DOM here.
const KEYS = {
  trips: 'bhejo-app-trips',
  profile: 'bhejo-app-profile',
  recent: 'bhejo-app-recent',
  session: 'bhejo-app-session',
  onboarded: 'bhejo-app-onboarded',
  saved: 'bhejo-app-saved',
};
export const SAVED_KINDS = ['home', 'work'];
const MAX_TRIPS = 50;
const MAX_RECENT = 6;
const MAX_LINE = 300;

export const isPlace = (p) =>
  !!p && typeof p.label === 'string' && p.label.length > 0 && Number.isFinite(p.lat) && Number.isFinite(p.lon);

const isTrip = (t) =>
  !!t && typeof t.ref === 'string' && typeof t.vehicle === 'string' && isPlace(t.from) && isPlace(t.to) && Number.isFinite(t.km);

/** A road line thinned to at most MAX_LINE points, keeping both ends, so a trip stays small in storage. */
export function thinLine(line, max = MAX_LINE) {
  if (!Array.isArray(line) || line.length <= max) return line ?? null;
  const step = (line.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => line[Math.round(i * step)]);
}

export function createStore(storage = globalThis.localStorage) {
  const read = (key, fallback) => {
    try {
      return JSON.parse(storage?.getItem(key) ?? 'null') ?? fallback;
    } catch {
      return fallback;
    }
  };
  const write = (key, value) => {
    try {
      storage?.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  };

  const trips = () => {
    const list = read(KEYS.trips, []);
    return Array.isArray(list) ? list.filter(isTrip) : [];
  };
  const saveTrips = (list) => (write(KEYS.trips, list.slice(0, MAX_TRIPS)), list.slice(0, MAX_TRIPS));

  return {
    trips,
    trip: (ref) => trips().find((t) => t.ref === ref) ?? null,
    /** Adds a trip at the top of the list, replacing one with the same reference. */
    addTrip: (trip) => saveTrips([{ ...trip, line: thinLine(trip.line) }, ...trips().filter((t) => t.ref !== trip.ref)]),
    updateTrip: (ref, change) => saveTrips(trips().map((t) => (t.ref === ref ? { ...t, ...change } : t))),
    removeTrip: (ref) => saveTrips(trips().filter((t) => t.ref !== ref)),
    clearTrips: () => saveTrips([]),

    profile() {
      const p = read(KEYS.profile, {});
      return { name: typeof p.name === 'string' ? p.name : '', phone: typeof p.phone === 'string' ? p.phone : '' };
    },
    saveProfile: (p) => write(KEYS.profile, { name: p.name ?? '', phone: p.phone ?? '' }),

    recent() {
      const list = read(KEYS.recent, []);
      return Array.isArray(list) ? list.filter(isPlace) : [];
    },
    /** The signed-in number, or null. */
    session() {
      const s = read(KEYS.session, null);
      return s && typeof s.phone === 'string' && /^\d{10}$/.test(s.phone) ? s : null;
    },
    signIn: (phone, now = Date.now()) => write(KEYS.session, { phone, since: now }),
    signOut: () => write(KEYS.session, null),

    onboarded: () => read(KEYS.onboarded, false) === true,
    setOnboarded: () => write(KEYS.onboarded, true),

    /** Saved places by kind (home, work), each a place or null. */
    saved() {
      const s = read(KEYS.saved, {});
      return Object.fromEntries(SAVED_KINDS.map((k) => [k, isPlace(s?.[k]) ? s[k] : null]));
    },
    setSaved(kind, place) {
      if (!SAVED_KINDS.includes(kind)) return;
      write(KEYS.saved, { ...this.saved(), [kind]: place && isPlace(place) ? place : null });
    },

    /** Puts a place first in the recent list, without repeating it. */
    remember(place) {
      if (!isPlace(place)) return;
      const { lat, lon, label, name, detail } = place;
      const list = [{ lat, lon, label, name, detail }, ...this.recent().filter((p) => p.label !== label)].slice(0, MAX_RECENT);
      write(KEYS.recent, list);
    },
  };
}

/** Minutes a trip takes at a vehicle's door-to-door average, rounded to 5, never under 10. */
export function etaMinutes(km, avgKmh) {
  return Math.max(10, Math.round(((km / avgKmh) * 60) / 5) * 5);
}

/** Minutes in words: 45 min, 1 h 20 min, 2 h. */
export function minutesText(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
