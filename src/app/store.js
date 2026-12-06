// What the app keeps on the phone: the session, the profile, business details, saved addresses, recent places,
// trips and notifications. Everything is read defensively, so a damaged or old entry is skipped or upgraded instead
// of breaking the app. No DOM here.
const KEYS = {
  trips: 'bhejo-app-trips',
  profile: 'bhejo-app-profile',
  recent: 'bhejo-app-recent',
  session: 'bhejo-app-session',
  onboarded: 'bhejo-app-onboarded',
  addresses: 'bhejo-app-addresses',
  inbox: 'bhejo-app-inbox',
  business: 'bhejo-app-business',
};
export const LABELS = ['Home', 'Work', 'Other'];
const MAX_TRIPS = 50;
const MAX_RECENT = 6;
const MAX_LINE = 300;
const MAX_INBOX = 60;

export const isPlace = (p) =>
  !!p && typeof p.label === 'string' && p.label.length > 0 && Number.isFinite(p.lat) && Number.isFinite(p.lon);

const isPoint = (pt) => !!pt && isPlace(pt.place);

/** Trips from before stops existed had `from` and `to`; they become a two-point trip. */
function upgradeTrip(t) {
  if (!t || typeof t !== 'object') return null;
  if (!Array.isArray(t.points) && isPlace(t.from) && isPlace(t.to)) t = { ...t, points: [{ place: t.from }, { place: t.to }] };
  if (typeof t.fare === 'number') t = { ...t, fare: { base: t.fare, distance: 0, help: 0, total: t.fare } };
  const ok = typeof t.ref === 'string' && typeof t.vehicle === 'string' && Number.isFinite(t.km)
    && Array.isArray(t.points) && t.points.length >= 2 && t.points.every(isPoint) && Number.isFinite(t.fare?.total);
  return ok ? t : null;
}

/** A road line thinned to at most MAX_LINE points, keeping both ends, so a trip stays small in storage. */
export function thinLine(line, max = MAX_LINE) {
  if (!Array.isArray(line) || line.length <= max) return line ?? null;
  const step = (line.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => line[Math.round(i * step)]);
}

/** A GSTIN: 2-digit state code, 10-character PAN, entity number, Z, check character. */
export const isGstin = (s) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(s ?? '').trim().toUpperCase());

export function createStore(storage = globalThis.localStorage, now = () => Date.now()) {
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
  const list = (key) => {
    const v = read(key, []);
    return Array.isArray(v) ? v : [];
  };

  const trips = () => list(KEYS.trips).map(upgradeTrip).filter(Boolean);
  const saveTrips = (all) => {
    const kept = all.slice(0, MAX_TRIPS);
    write(KEYS.trips, kept);
    return kept;
  };

  const api = {
    // ----- Trips -----
    trips,
    trip: (ref) => trips().find((t) => t.ref === ref) ?? null,
    /** Adds a trip at the top of the list, replacing one with the same reference. */
    addTrip: (trip) => saveTrips([{ ...trip, line: thinLine(trip.line), approach: thinLine(trip.approach, 120) }, ...trips().filter((t) => t.ref !== trip.ref)]),
    updateTrip: (ref, change) => saveTrips(trips().map((t) => (t.ref === ref ? { ...t, ...change } : t))),
    removeTrip: (ref) => saveTrips(trips().filter((t) => t.ref !== ref)),
    clearTrips: () => saveTrips([]),

    // ----- Session and profile -----
    session() {
      const s = read(KEYS.session, null);
      return s && typeof s.phone === 'string' && /^\d{10}$/.test(s.phone) ? s : null;
    },
    signIn: (phone) => write(KEYS.session, { phone, since: now() }),
    signOut: () => write(KEYS.session, null),
    onboarded: () => read(KEYS.onboarded, false) === true,
    setOnboarded: () => write(KEYS.onboarded, true),

    profile() {
      const p = read(KEYS.profile, {});
      const str = (v) => (typeof v === 'string' ? v : '');
      return { name: str(p.name), phone: str(p.phone), email: str(p.email) };
    },
    saveProfile: (p) => write(KEYS.profile, { name: p.name ?? '', phone: p.phone ?? '', email: p.email ?? '' }),

    business() {
      const b = read(KEYS.business, {});
      const str = (v) => (typeof v === 'string' ? v : '');
      return { company: str(b.company), gstin: str(b.gstin), address: str(b.address) };
    },
    saveBusiness: (b) => write(KEYS.business, { company: b.company ?? '', gstin: (b.gstin ?? '').toUpperCase(), address: b.address ?? '' }),

    // ----- Saved addresses -----
    addresses: () => list(KEYS.addresses).filter((a) => a && typeof a.id === 'string' && isPlace(a.place)),
    /** Adds or replaces an address. Only one Home and one Work are kept: saving a new one moves the old to Other. */
    saveAddress(address) {
      const id = address.id || `a${now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
      const label = LABELS.includes(address.label) ? address.label : 'Other';
      const rest = api.addresses()
        .filter((a) => a.id !== id)
        .map((a) => (label !== 'Other' && a.label === label ? { ...a, label: 'Other' } : a));
      const saved = { ...address, id, label };
      write(KEYS.addresses, [saved, ...rest].slice(0, 20));
      return saved;
    },
    removeAddress: (id) => write(KEYS.addresses, api.addresses().filter((a) => a.id !== id)),

    // ----- Recent places -----
    recent: () => list(KEYS.recent).filter(isPlace),
    remember(place) {
      if (!isPlace(place)) return;
      const { lat, lon, label, name, detail } = place;
      write(KEYS.recent, [{ lat, lon, label, name, detail }, ...api.recent().filter((p) => p.label !== label)].slice(0, MAX_RECENT));
    },

    // ----- Notifications -----
    inbox: () => list(KEYS.inbox).filter((n) => n && typeof n.id === 'string' && typeof n.title === 'string'),
    /** Adds a notification once: a second one with the same id is ignored. Returns true when it was new. */
    notify(n) {
      const all = api.inbox();
      if (all.some((x) => x.id === n.id)) return false;
      write(KEYS.inbox, [{ at: now(), read: false, ...n }, ...all].slice(0, MAX_INBOX));
      return true;
    },
    unread: () => api.inbox().filter((n) => !n.read).length,
    markAllRead: () => write(KEYS.inbox, api.inbox().map((n) => ({ ...n, read: true }))),
    clearInbox: () => write(KEYS.inbox, []),
  };
  return api;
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
