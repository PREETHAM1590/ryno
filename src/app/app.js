// The Bhejo app: book a vehicle, keep your trips, install it on the phone. Installable as a web app (see
// /app/manifest.webmanifest and /app/sw.js). Screens are picked by the address hash, so the phone's back
// button and gesture move between them like a native app.
import '@fontsource-variable/archivo/wdth.css';
import './app.css';
import { VEHICLES, ORDER, INCLUDED_KM, fare } from '../data.js';
import { BRAND } from '../brand.js';
import { normalizePhone, showPhone, bookingRef, SLOTS, slotText, whenText, whenProblem, dayValue, bookingMessage } from '../booking.js';
import { searchPlaces, reversePlace, roadRoute, directionsUrl, createMap } from '../trip.js';
import { createStore, etaMinutes, minutesText } from './store.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const rupees = (n) => `₹${n.toLocaleString('en-IN')}`;
const km1 = (km) => (km < 10 ? km.toFixed(1) : Math.round(km).toString());
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || BRAND.accent;

const store = createStore();

const state = {
  from: null,
  to: null,
  km: null,
  line: null,
  routing: false,
  vehicle: 'mini',
  helper: false,
  when: { now: true },
};

// ---------- Small pieces ----------

let toastTimer = 0;
function toast(text) {
  const el = $('[data-toast]');
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 3200);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Opens the booking message, written out, in WhatsApp when Bhejo has a number, otherwise in the email app. */
function sendToBhejo(subject, message) {
  if (BRAND.whatsapp) window.open(`https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
  else location.href = `mailto:hello@${BRAND.domain}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}
const channel = BRAND.whatsapp ? 'WhatsApp' : 'email';

/** A button that asks for a second tap within four seconds before it acts. The words change on `label`. */
function twoTap(button, idle, armed, act, label = button) {
  let timer = 0;
  label.textContent = idle;
  button.addEventListener('click', () => {
    if (button.dataset.armed) {
      clearTimeout(timer);
      delete button.dataset.armed;
      label.textContent = idle;
      act();
      return;
    }
    button.dataset.armed = '1';
    label.textContent = armed;
    timer = setTimeout(() => {
      delete button.dataset.armed;
      label.textContent = idle;
    }, 4000);
  });
  return (text) => {
    idle = text;
    if (!button.dataset.armed) label.textContent = text;
  };
}

function factsHtml(rows) {
  return rows
    .filter(([, v]) => v)
    .map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`)
    .join('');
}

const helperOn = () => state.helper && VEHICLES[state.vehicle].helper > 0;

// ---------- Maps, created the first time they are seen ----------

const maps = {};
async function mapFor(name) {
  maps[name] ??= createMap($(`[data-map="${name}"]`), accent);
  const map = await maps[name];
  requestAnimationFrame(() => map.resize());
  return map;
}

// ---------- Book ----------

function renderVehicles() {
  const box = $('[data-vehicles]');
  box.innerHTML = ORDER.map((id) => {
    const v = VEHICLES[id];
    const price = state.km ? rupees(fare(id, state.km, state.helper && v.helper > 0).total) : `from ${rupees(v.base)}`;
    const eta = state.km ? ` · ${minutesText(etaMinutes(state.km, v.avgKmh))}` : '';
    return `<label class="vehicle">
      <input type="radio" name="vehicle" value="${id}" ${id === state.vehicle ? 'checked' : ''} />
      <span class="vehicle__name">${escapeHtml(v.name)}<small>${escapeHtml(v.payload)} · ${escapeHtml(v.space)}${eta}</small></span>
      <span class="vehicle__fare">${price}</span>
    </label>`;
  }).join('');
}

function renderBook() {
  for (const key of ['from', 'to']) {
    const el = $(`[data-place="${key}"]`);
    el.textContent = state[key]?.label ?? (key === 'from' ? 'Where from?' : 'Where to?');
    el.classList.toggle('is-empty', !state[key]);
  }
  $('[data-swap]').hidden = !(state.from || state.to);

  const v = VEHICLES[state.vehicle];
  const meta = $('[data-route-meta]');
  if (state.routing) meta.textContent = 'Finding the road route…';
  else if (state.km) meta.textContent = `${km1(state.km)} km by road · about ${minutesText(etaMinutes(state.km, v.avgKmh))} in a ${v.name.toLowerCase()} · first ${INCLUDED_KM} km included`;
  else if (state.from && state.to) meta.textContent = 'No road route between these places. Try a place nearby.';
  else meta.textContent = 'Add a pickup and a drop to see the fare';

  renderVehicles();

  const row = $('[data-helper-row]');
  row.hidden = v.helper === 0;
  $('[data-helper]').checked = state.helper;
  $('[data-helper-price]').textContent = v.helper ? `${rupees(v.helper)} · loads and unloads with the driver` : '';

  const total = state.km ? fare(state.vehicle, state.km, helperOn()).total : null;
  $('[data-total]').textContent = total === null ? '–' : rupees(total);
  const book = $('[data-book]');
  book.textContent = `Book ${v.name.toLowerCase()}`;
  book.disabled = !state.km || state.routing;
}

let routeAbort = null;
async function updateRoute() {
  routeAbort?.abort();
  state.km = null;
  state.line = null;
  const map = await mapFor('book');
  map.show({ from: state.from, to: state.to });
  if (!state.from || !state.to) {
    state.routing = false;
    return renderBook();
  }
  routeAbort = new AbortController();
  state.routing = true;
  renderBook();
  try {
    const route = await roadRoute(state.from, state.to, routeAbort.signal);
    state.km = route.km;
    state.line = route.line;
    map.show({ from: state.from, to: state.to, line: route.line });
  } catch (err) {
    if (err.name === 'AbortError') return;
  }
  state.routing = false;
  renderBook();
}

function setPlace(key, place) {
  state[key] = place;
  if (place) store.remember(place);
  updateRoute();
}

$('[data-vehicles]').addEventListener('change', (e) => {
  state.vehicle = e.target.value;
  renderBook();
});
$('[data-helper]').addEventListener('change', (e) => {
  state.helper = e.target.checked;
  renderBook();
});
$('[data-swap]').addEventListener('click', () => {
  [state.from, state.to] = [state.to, state.from];
  updateRoute();
});
for (const b of $$('[data-pick]')) b.addEventListener('click', () => go(`#/search/${b.dataset.pick}`));

// Pickup time: now, or a day in the next week and a two-hour window.
function renderDays() {
  const select = $('[data-day]');
  const today = new Date();
  const names = ['Today', 'Tomorrow'];
  select.innerHTML = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const label = names[i] ?? d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    return `<option value="${dayValue(d)}">${label}</option>`;
  }).join('');
  // Late in the evening every window today has gone, so start on tomorrow.
  if (SLOTS.every((s) => s <= today.getHours())) select.selectedIndex = 1;
}

function renderSlots() {
  const day = $('[data-day]').value;
  const now = new Date();
  const open = SLOTS.filter((slot) => !whenProblem({ day, slot }, now));
  if (!open.includes(state.when.slot)) state.when = { day, slot: open[0] };
  state.when.day = day;
  $('[data-slots]').innerHTML = SLOTS.map((slot) => {
    const off = !open.includes(slot);
    return `<label class="slot"><input type="radio" name="slot" value="${slot}" ${slot === state.when.slot ? 'checked' : ''} ${off ? 'disabled' : ''} /><span>${slotText(slot)}</span></label>`;
  }).join('');
}

$('.segmented [name="when"]').closest('.segmented').addEventListener('change', (e) => {
  const later = e.target.value === 'later';
  $('[data-later]').hidden = !later;
  state.when = later ? { day: $('[data-day]').value, slot: undefined } : { now: true };
  if (later) renderSlots();
});
$('[data-day]').addEventListener('change', renderSlots);
$('[data-slots]').addEventListener('change', (e) => {
  state.when = { day: $('[data-day]').value, slot: Number(e.target.value) };
});

// ---------- Place search ----------

let searchFor = 'from';
let searchAbort = null;
let searchTimer = 0;

function placeRow(p) {
  return `<li><button class="result" type="button" data-lat="${p.lat}" data-lon="${p.lon}" data-label="${escapeHtml(p.label)}">
    <span class="result__name">${escapeHtml(p.name ?? p.label)}</span>
    ${p.detail ? `<span class="result__detail">${escapeHtml(p.detail)}</span>` : ''}
  </button></li>`;
}

function showRecent() {
  const recent = store.recent();
  $('[data-search-note]').textContent = recent.length ? 'Recent' : '';
  $('[data-results]').innerHTML = recent.map(placeRow).join('');
}

function openSearch(key) {
  searchFor = key === 'to' ? 'to' : 'from';
  const panel = $('[data-search]');
  const input = $('[data-search-input]');
  input.placeholder = searchFor === 'from' ? 'Search the pickup place' : 'Search the drop place';
  input.value = '';
  panel.hidden = false;
  showRecent();
  input.focus();
}

function closeSearch() {
  searchAbort?.abort();
  $('[data-search]').hidden = true;
}

$('[data-search-input]').addEventListener('input', (e) => {
  const q = e.target.value.trim();
  clearTimeout(searchTimer);
  searchAbort?.abort();
  if (q.length < 3) return showRecent();
  $('[data-search-note]').textContent = 'Searching…';
  searchTimer = setTimeout(async () => {
    searchAbort = new AbortController();
    try {
      const places = await searchPlaces(q, searchAbort.signal);
      $('[data-search-note]').textContent = places.length ? '' : 'Nothing found. Try the area or a landmark nearby.';
      $('[data-results]').innerHTML = places.map(placeRow).join('');
    } catch (err) {
      if (err.name !== 'AbortError') $('[data-search-note]').textContent = 'Search is not reachable. Check the connection and try again.';
    }
  }, 250);
});

$('[data-results]').addEventListener('click', (e) => {
  const b = e.target.closest('.result');
  if (!b) return;
  const name = $('.result__name', b).textContent;
  const detail = $('.result__detail', b)?.textContent ?? '';
  pickPlace({ lat: Number(b.dataset.lat), lon: Number(b.dataset.lon), label: b.dataset.label, name, detail });
});

function pickPlace(place) {
  const key = searchFor;
  back('#/book');
  setPlace(key, place);
}

$('[data-locate]').addEventListener('click', () => {
  const note = $('[data-search-note]');
  if (!navigator.geolocation) return (note.textContent = 'This phone does not share its location with the browser.');
  note.textContent = 'Finding where you are…';
  navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      const lat = Number(coords.latitude.toFixed(6));
      const lon = Number(coords.longitude.toFixed(6));
      let place = null;
      try {
        place = await reversePlace(lat, lon);
      } catch {}
      pickPlace(place ? { ...place, lat, lon } : { lat, lon, name: 'Current location', label: `Current location (${lat.toFixed(4)}, ${lon.toFixed(4)})` });
    },
    (err) => {
      note.textContent = err.code === err.PERMISSION_DENIED
        ? 'Location is turned off for Bhejo. Allow it in the browser settings, or search instead.'
        : 'Could not find your location. Search for the place instead.';
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
});

$('[data-search-close]').addEventListener('click', () => back('#/book'));
$('[data-search]').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') back('#/book');
});

// ---------- Confirm and send ----------

const confirmDialog = $('[data-confirm]');
const confirmForm = $('[data-confirm-form]');
const cf = (name) => confirmForm.elements[name];

function openConfirm() {
  if (!state.km) return go('#/book', true);
  const v = VEHICLES[state.vehicle];
  if (!state.when.now && whenProblem(state.when)) {
    toast(whenProblem(state.when));
    return go('#/book', true);
  }
  $('[data-confirm-facts]').innerHTML = factsHtml([
    ['Pickup', state.from.label],
    ['Drop', state.to.label],
    ['When', whenText(state.when)],
    ['Vehicle', `${v.name}${helperOn() ? ', with a loading helper' : ''}`],
    ['Estimated fare', `${rupees(fare(state.vehicle, state.km, helperOn()).total)} for ${km1(state.km)} km`],
  ]);
  const profile = store.profile();
  if (!cf('phone').value) cf('phone').value = profile.phone ? showPhone(profile.phone) : '';
  if (!cf('name').value) cf('name').value = profile.name;
  $('[data-confirm-error]').textContent = '';
  $('[data-confirm-note]').textContent = `Sending opens the booking, written out, in your ${channel} app. Send it from there and Bhejo calls you to confirm the driver.`;
  if (!confirmDialog.open) confirmDialog.showModal();
  if (!cf('phone').value) cf('phone').focus();
}

confirmForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const phone = normalizePhone(cf('phone').value);
  if (!phone) {
    $('[data-confirm-error]').textContent = 'Enter a 10-digit mobile number, like 98765 43210.';
    cf('phone').setAttribute('aria-invalid', 'true');
    return cf('phone').focus();
  }
  const v = VEHICLES[state.vehicle];
  const helper = helperOn();
  const total = fare(state.vehicle, state.km, helper).total;
  const trip = {
    ref: bookingRef(),
    createdAt: new Date().toISOString(),
    from: state.from,
    to: state.to,
    km: state.km,
    line: state.line,
    vehicle: state.vehicle,
    helper,
    when: state.when,
    whenText: whenText(state.when),
    fare: total,
    name: cf('name').value.trim(),
    phone,
    notes: cf('notes').value.trim(),
    status: 'requested',
  };
  store.addTrip(trip);
  store.saveProfile({ name: trip.name, phone });
  // Inside the tap, so the browser lets it open.
  sendToBhejo(`Booking request ${trip.ref}`, messageFor(trip));
  cf('notes').value = '';
  confirmDialog.close();
  go(`#/trip/${trip.ref}`, true);
  toast(`Booking ${trip.ref} is written out in ${channel}. Send it there to book.`);
});

function messageFor(trip) {
  return bookingMessage({
    ref: trip.ref,
    pickup: trip.from.label,
    drop: trip.to.label,
    when: trip.whenText,
    vehicle: VEHICLES[trip.vehicle]?.name ?? trip.vehicle,
    moving: 'Goods, booked from the Bhejo app',
    helper: trip.helper,
    km: km1(trip.km),
    fare: rupees(trip.fare),
    name: trip.name,
    phone: showPhone(trip.phone),
    notes: trip.notes,
    route: directionsUrl(trip.from, trip.to),
  });
}

cf('phone').addEventListener('input', () => cf('phone').removeAttribute('aria-invalid'));
$('[data-confirm-close]').addEventListener('click', () => back('#/book'));
confirmDialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  back('#/book');
});
confirmDialog.addEventListener('click', (e) => {
  if (e.target === confirmDialog) back('#/book');
});
$('[data-book]').addEventListener('click', () => go('#/confirm'));

// ---------- Trips ----------

const dateText = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const shortPlace = (p) => p.name ?? p.label.split(',')[0];

function renderTrips() {
  const trips = store.trips();
  $('[data-trips-empty]').hidden = trips.length > 0;
  $('[data-trips]').innerHTML = trips.map((t) => {
    const v = VEHICLES[t.vehicle];
    return `<li><a class="tripcard ${t.status === 'cancelled' ? 'is-cancelled' : ''}" href="#/trip/${encodeURIComponent(t.ref)}">
      <span class="tripcard__top"><span>${escapeHtml(v?.name ?? t.vehicle)} · ${escapeHtml(t.whenText)}</span><strong>${rupees(t.fare)}</strong></span>
      <span class="tripcard__route"><span class="route__dot route__dot--from" aria-hidden="true"></span>${escapeHtml(shortPlace(t.from))}</span>
      <span class="tripcard__route"><span class="route__dot route__dot--to" aria-hidden="true"></span>${escapeHtml(shortPlace(t.to))}</span>
      <span class="tripcard__meta">${escapeHtml(t.ref)} · ${t.status === 'cancelled' ? 'Cancelled' : 'Requested'} · ${dateText(t.createdAt)}</span>
    </a></li>`;
  }).join('');
}

let current = null;

const setCancelText = twoTap($('[data-trip-cancel]'), 'Cancel this booking', 'Tap again to cancel', () => {
  if (!current) return;
  if (current.status === 'cancelled') {
    store.removeTrip(current.ref);
    toast(`${current.ref} removed`);
    return go('#/trips', true);
  }
  sendToBhejo(`Cancel booking ${current.ref}`, `Please cancel booking ${current.ref} (${current.whenText}, ${current.from.label} to ${current.to.label}).\n\nPhone: ${showPhone(current.phone)}`);
  store.updateTrip(current.ref, { status: 'cancelled' });
  toast(`The cancellation is written out in ${channel}. Send it to let Bhejo know.`);
  renderTrip(current.ref);
});

async function renderTrip(ref) {
  current = store.trip(ref);
  if (!current) return go('#/trips', true);
  const t = current;
  const v = VEHICLES[t.vehicle];
  const cancelled = t.status === 'cancelled';
  $('[data-trip-title]').textContent = `${shortPlace(t.from)} to ${shortPlace(t.to)}`;
  const status = $('[data-trip-status]');
  status.classList.toggle('is-cancelled', cancelled);
  status.textContent = cancelled
    ? 'Cancelled on this phone'
    : `Requested · Bhejo calls ${showPhone(t.phone)} to confirm the driver`;
  $('[data-trip-facts]').innerHTML = factsHtml([
    ['Reference', t.ref],
    ['Pickup', t.from.label],
    ['Drop', t.to.label],
    ['When', t.whenText],
    ['Vehicle', `${v?.name ?? t.vehicle}${t.helper ? ', with a loading helper' : ''}`],
    ['Distance', `${km1(t.km)} km by road`],
    ['Estimated fare', rupees(t.fare)],
    ['Notes', t.notes],
    ['Booked', dateText(t.createdAt)],
  ]);
  $('[data-trip-resend]').hidden = cancelled;
  $('[data-trip-directions]').href = directionsUrl(t.from, t.to);
  setCancelText(cancelled ? 'Remove from this list' : 'Cancel this booking');
  const map = await mapFor('trip');
  if (current === t) map.show({ from: t.from, to: t.to, line: t.line });
}

$('[data-trip-resend]').addEventListener('click', () => current && sendToBhejo(`Booking request ${current.ref}`, messageFor(current)));
$('[data-trip-again]').addEventListener('click', () => {
  if (!current) return;
  Object.assign(state, { from: current.from, to: current.to, vehicle: current.vehicle, helper: current.helper });
  go('#/book');
  updateRoute();
});
$('[data-trip-share]').addEventListener('click', async () => {
  if (!current) return;
  const t = current;
  const text = `Bhejo booking ${t.ref}: ${VEHICLES[t.vehicle]?.name}, ${t.whenText}, ${t.from.label} to ${t.to.label}. Estimated fare ${rupees(t.fare)}.`;
  if (navigator.share) {
    try {
      return await navigator.share({ title: `Bhejo booking ${t.ref}`, text, url: directionsUrl(t.from, t.to) });
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  toast((await copyText(text)) ? 'Trip copied' : 'Could not copy on this phone');
});

// ---------- Account ----------

const profileForm = $('[data-profile]');
function renderAccount() {
  const p = store.profile();
  profileForm.elements.name.value = p.name;
  profileForm.elements.phone.value = p.phone ? showPhone(p.phone) : '';
  $('[data-profile-error]').textContent = '';
  let saved = null;
  try {
    saved = localStorage.getItem('bhejo-theme');
  } catch {}
  $(`[data-theme-pick] [value="${saved ?? 'system'}"]`).checked = true;
}

profileForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = profileForm.elements.phone.value.trim();
  const phone = raw ? normalizePhone(raw) : '';
  if (phone === null) return ($('[data-profile-error]').textContent = 'Enter a 10-digit mobile number, like 98765 43210.');
  store.saveProfile({ name: profileForm.elements.name.value.trim(), phone });
  renderAccount();
  toast('Saved');
});

const dark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem('bhejo-theme');
  } catch {}
  const isDark = saved ? saved === 'dark' : dark.matches;
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  $('meta[name="theme-color"]').content = isDark ? '#151619' : '#ffffff';
}
dark.addEventListener('change', applyTheme);
$('[data-theme-pick]').addEventListener('change', (e) => {
  try {
    if (e.target.value === 'system') localStorage.removeItem('bhejo-theme');
    else localStorage.setItem('bhejo-theme', e.target.value);
  } catch {}
  applyTheme();
});

twoTap($('[data-clear]'), 'Clear trips on this phone', 'Tap again to clear every trip', () => {
  store.clearTrips();
  toast('Trips cleared');
}, $('[data-clear-text]'));

// ---------- Install ----------

let installEvent = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
let installDismissed = false;
try {
  installDismissed = sessionStorage.getItem('bhejo-install-dismissed') === '1';
} catch {}

function renderInstall() {
  const can = !standalone && (installEvent || ios);
  $('[data-install-row]').hidden = !can;
  $('[data-install]').hidden = !can || installDismissed;
  $('[data-install-text]').textContent = installEvent
    ? 'Install Bhejo on this phone'
    : 'To install, tap Share, then Add to Home Screen';
  $('[data-install-go]').hidden = !installEvent;
}

async function install() {
  if (!installEvent) return toast('Tap Share in the browser, then Add to Home Screen');
  installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  installEvent = null;
  if (outcome === 'accepted') toast('Bhejo is on your home screen');
  renderInstall();
}

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  renderInstall();
});
addEventListener('appinstalled', () => {
  installEvent = null;
  renderInstall();
});
$('[data-install-go]').addEventListener('click', install);
$('[data-install-row]').addEventListener('click', install);
$('[data-install-close]').addEventListener('click', () => {
  installDismissed = true;
  try {
    sessionStorage.setItem('bhejo-install-dismissed', '1');
  } catch {}
  renderInstall();
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {}));
}

// ---------- Router ----------

const TITLES = { book: 'Book a trip', trips: 'Your trips', trip: 'Trip', account: 'Account' };

// Each history entry remembers how many app screens lie behind it, so Back inside the app never leaves it.
let depth = 0;
let replacing = false;

function go(hash, replace = false) {
  if (location.hash === hash) return route();
  replacing = replace;
  if (replace) location.replace(hash);
  else location.hash = hash;
}

/** Steps back when the screen was opened from inside the app, otherwise goes to the fallback. */
function back(fallback) {
  if (history.state?.depth > 0) history.back();
  else go(fallback, true);
}

function route() {
  const [, name = 'book', arg = ''] = location.hash.match(/^#\/([a-z]+)\/?(.*)$/) ?? [];
  const overlay = name === 'search' || name === 'confirm';
  const screen = name === 'search' || name === 'confirm' ? 'book' : TITLES[name] ? name : 'book';
  if (typeof history.state?.depth !== 'number') history.replaceState({ depth: replacing ? depth : depth + 1 }, '');
  depth = history.state.depth;
  replacing = false;

  for (const el of $$('[data-screen]')) el.hidden = el.dataset.screen !== screen;
  const tab = screen === 'trip' ? 'trips' : screen;
  for (const a of $$('[data-tab]')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  $('[data-title]').textContent = TITLES[screen];
  document.body.dataset.view = screen;

  if (name === 'search') openSearch(decodeURIComponent(arg));
  else closeSearch();
  if (name === 'confirm') openConfirm();
  else if (confirmDialog.open) confirmDialog.close();

  if (screen === 'book') {
    renderBook();
    mapFor('book');
  } else if (screen === 'trips') renderTrips();
  else if (screen === 'trip') renderTrip(decodeURIComponent(arg));
  else if (screen === 'account') renderAccount();
  if (!overlay) scrollTo(0, 0);
}

addEventListener('hashchange', route);

// ---------- Start ----------

history.replaceState({ depth: 0 }, '');
$('[data-domain]').textContent = BRAND.domain;
$('[data-channel]').textContent = channel;
applyTheme();
renderDays();
renderInstall();
route();
updateRoute();
