// The Bhejo app: splash, onboarding, sign-in with a code, then book a vehicle, keep trips and manage the account.
// Installable as a web app (see /app/manifest.webmanifest and /app/sw.js). Screens are picked by the address hash,
// so the phone's back button and gesture move between them like a native app.
import '@fontsource-variable/archivo/wdth.css';
import './app.css';
import { VEHICLES, ORDER, INCLUDED_KM, fare } from '../data.js';
import { BRAND } from '../brand.js';
import { normalizePhone, showPhone, bookingRef, SLOTS, slotText, whenText, whenProblem, dayValue, bookingMessage } from '../booking.js';
import { searchPlaces, reversePlace, roadRoute, directionsUrl, createMap } from '../trip.js';
import { mountFigures } from '../figures.js';
import { createStore, etaMinutes, minutesText, SAVED_KINDS } from './store.js';
import { createCode, checkCode, resendIn, codeMessage, initials, MAX_TRIES } from './auth.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const rupees = (n) => `₹${n.toLocaleString('en-IN')}`;
const km1 = (km) => (km < 10 ? km.toFixed(1) : Math.round(km).toString());
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || BRAND.accent;
const scroller = $('[data-scroller]');
const KIND_NAMES = { home: 'Home', work: 'Work' };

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
  pending: null, // the sign-in code waiting to be typed
  lastSent: null, // the trip on the Sent screen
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

/** Opens a message to Bhejo, written out, in WhatsApp when Bhejo has a number, otherwise in the email app. */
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
const shortPlace = (p) => p.name ?? p.label.split(',')[0];
const dateText = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function renderMe() {
  const p = store.profile();
  const phone = store.session()?.phone ?? p.phone;
  for (const el of $$('[data-initials]')) el.textContent = initials(p.name, phone);
}

// ---------- Maps, created the first time they are seen ----------

const maps = {};
async function mapFor(name) {
  maps[name] ??= createMap($(`[data-map="${name}"]`), accent);
  const map = await maps[name];
  requestAnimationFrame(() => map.resize());
  return map;
}

// ---------- Splash ----------

function hideSplash() {
  const splash = $('[data-splash]');
  splash.classList.add('is-gone');
  setTimeout(() => splash.remove(), 400);
}

// ---------- Onboarding ----------

const slides = $('[data-slides]');
const slideCount = slides.children.length;
const slideAt = () => Math.round(slides.scrollLeft / Math.max(1, slides.clientWidth));
let figuresMounted = false;

function renderWelcome() {
  if (!figuresMounted) {
    figuresMounted = true;
    mountFigures($('[data-screen="welcome"]'));
  }
  const i = slideAt();
  $$('[data-dots] span').forEach((d, n) => d.classList.toggle('is-on', n === i));
  $('[data-welcome-next]').textContent = i === slideCount - 1 ? 'Get started' : 'Next';
}

slides.addEventListener('scroll', () => requestAnimationFrame(renderWelcome), { passive: true });
$('[data-welcome-next]').addEventListener('click', () => {
  const i = slideAt();
  if (i >= slideCount - 1) return finishWelcome();
  slides.scrollTo({ left: (i + 1) * slides.clientWidth, behavior: reducedMotion ? 'auto' : 'smooth' });
});
$('[data-welcome-done]').addEventListener('click', finishWelcome);
function finishWelcome() {
  store.setOnboarded();
  go(store.session() ? '#/home' : '#/login', true);
}

// ---------- Sign in ----------

const loginForm = $('[data-login]');
const loginPhone = loginForm.elements.phone;

loginPhone.addEventListener('input', () => {
  $('[data-login-error]').textContent = '';
  loginPhone.removeAttribute('aria-invalid');
  $('[data-login-go]').disabled = !normalizePhone(loginPhone.value);
});

loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const phone = normalizePhone(loginPhone.value);
  if (!phone) {
    $('[data-login-error]').textContent = 'Enter a 10-digit mobile number, like 98765 43210.';
    loginPhone.setAttribute('aria-invalid', 'true');
    return loginPhone.focus();
  }
  state.pending = createCode(phone);
  go('#/verify');
});

const verifyForm = $('[data-verify]');
const otpInput = $('[data-otp-input]');
let resendTimer = 0;

function renderOtp() {
  const digits = otpInput.value;
  $$('[data-otp-box]').forEach((box, i) => {
    box.textContent = digits[i] ?? '';
    box.classList.toggle('is-current', i === Math.min(digits.length, 3) && document.activeElement === otpInput);
  });
}

function renderResend() {
  const wait = resendIn(state.pending);
  const b = $('[data-resend]');
  b.disabled = wait > 0;
  b.textContent = wait > 0 ? `Send a new code in 0:${String(wait).padStart(2, '0')}` : 'Send a new code';
}

function renderVerify() {
  if (!state.pending) return go('#/login', true);
  $('[data-verify-phone]').textContent = showPhone(state.pending.phone);
  $('[data-demo-code]').textContent = state.pending.code;
  $('[data-verify-error]').textContent = '';
  otpInput.value = '';
  renderOtp();
  renderResend();
  clearInterval(resendTimer);
  resendTimer = setInterval(() => {
    if (!$('[data-screen="verify"]').hidden) renderResend();
    else clearInterval(resendTimer);
  }, 1000);
  setTimeout(() => otpInput.focus(), 300);
}

otpInput.addEventListener('input', () => {
  otpInput.value = otpInput.value.replace(/\D/g, '').slice(0, 4);
  $('[data-verify-error]').textContent = '';
  renderOtp();
  if (otpInput.value.length === 4) verifyForm.requestSubmit();
});
otpInput.addEventListener('focus', renderOtp);
otpInput.addEventListener('blur', renderOtp);

verifyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const { result, pending } = checkCode(state.pending, otpInput.value);
  if (result !== 'ok') {
    state.pending = pending ?? state.pending;
    $('[data-verify-error]').textContent = codeMessage(result, MAX_TRIES - (state.pending?.tries ?? 0));
    otpInput.value = '';
    renderOtp();
    return otpInput.focus();
  }
  const phone = state.pending.phone;
  state.pending = null;
  store.signIn(phone);
  store.saveProfile({ ...store.profile(), phone });
  renderMe();
  go(store.profile().name ? '#/home' : '#/name', true);
});

$('[data-demo-fill]').addEventListener('click', () => {
  otpInput.value = state.pending?.code ?? '';
  otpInput.dispatchEvent(new Event('input'));
});
$('[data-resend]').addEventListener('click', () => {
  if (!state.pending || resendIn(state.pending) > 0) return;
  state.pending = createCode(state.pending.phone);
  renderVerify();
  toast('A new code is on its way');
});
for (const b of $$('[data-verify-back]')) b.addEventListener('click', () => go('#/login', true));

const nameForm = $('[data-name-form]');
nameForm.addEventListener('submit', (e) => {
  e.preventDefault();
  store.saveProfile({ ...store.profile(), name: nameForm.elements.name.value.trim() });
  renderMe();
  go('#/home', true);
});
$('[data-name-skip]').addEventListener('click', () => go('#/home', true));

// ---------- Home ----------

function renderHome() {
  const saved = store.saved();
  $('[data-saved-chips]').innerHTML = SAVED_KINDS.map((k) => {
    const p = saved[k];
    return p
      ? `<button class="chip" type="button" data-go-saved="${k}"><strong>${KIND_NAMES[k]}</strong> ${escapeHtml(shortPlace(p))}</button>`
      : `<a class="chip chip--add" href="#/places">Add ${KIND_NAMES[k].toLowerCase()}</a>`;
  }).join('');

  $('[data-tiles]').innerHTML = ORDER.map((id) => {
    const v = VEHICLES[id];
    return `<button class="tile" type="button" data-go-vehicle="${id}">
      <span class="tile__name">${escapeHtml(v.name)}</span>
      <span class="tile__meta">Up to ${escapeHtml(v.payload)}</span>
      <span class="tile__fare">from ${rupees(v.base)}</span>
    </button>`;
  }).join('');

  const last = store.trips()[0];
  $('[data-last]').hidden = !last;
  if (last) $('[data-last-trip]').innerHTML = tripCard(last);
}

let afterBook = null;
$('[data-whereto]').addEventListener('click', () => {
  afterBook = '#/search/to';
  go('#/book');
});
$('[data-saved-chips]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-go-saved]');
  if (!b) return;
  state.to = store.saved()[b.dataset.goSaved];
  go('#/book');
  updateRoute();
});
$('[data-tiles]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-go-vehicle]');
  if (!b) return;
  state.vehicle = b.dataset.goVehicle;
  go('#/book');
});

// ---------- Book ----------

function renderVehicles() {
  $('[data-vehicles]').innerHTML = ORDER.map((id) => {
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

  $('[data-helper-row]').hidden = v.helper === 0;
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

$('[data-when]').addEventListener('change', (e) => {
  const later = e.target.value === 'later';
  $('[data-later]').hidden = !later;
  state.when = later ? { day: $('[data-day]').value, slot: undefined } : { now: true };
  if (later) renderSlots();
});
$('[data-day]').addEventListener('change', renderSlots);
$('[data-slots]').addEventListener('change', (e) => {
  state.when = { day: $('[data-day]').value, slot: Number(e.target.value) };
});

// ---------- Place search: for the pickup, the drop, or a saved place ----------

let searchFor = 'from';
let searchAbort = null;
let searchTimer = 0;

function placeRow(p, tag = '') {
  return `<li><button class="result" type="button" data-lat="${p.lat}" data-lon="${p.lon}" data-label="${escapeHtml(p.label)}" data-name="${escapeHtml(p.name ?? '')}" data-detail="${escapeHtml(p.detail ?? '')}">
    <span class="result__name">${tag ? `<span class="result__tag">${tag}</span>` : ''}${escapeHtml(p.name ?? p.label)}</span>
    ${p.detail ? `<span class="result__detail">${escapeHtml(p.detail)}</span>` : ''}
  </button></li>`;
}

function showRecent() {
  const recent = store.recent();
  $('[data-search-note]').textContent = recent.length ? 'Recent' : '';
  $('[data-results]').innerHTML = recent.map((p) => placeRow(p)).join('');
}

function openSearch(key) {
  searchFor = ['from', 'to', ...SAVED_KINDS].includes(key) ? key : 'from';
  const panel = $('[data-search]');
  const input = $('[data-search-input]');
  input.placeholder = {
    from: 'Search the pickup place',
    to: 'Search the drop place',
    home: 'Search your home address',
    work: 'Search your work address',
  }[searchFor];
  input.value = '';
  // Saved places are offered for the pickup and the drop, not while saving one.
  const saved = store.saved();
  const offer = SAVED_KINDS.includes(searchFor) ? [] : SAVED_KINDS.filter((k) => saved[k]);
  $('[data-search-saved]').innerHTML = offer.length ? `<ul>${offer.map((k) => placeRow(saved[k], KIND_NAMES[k])).join('')}</ul>` : '';
  panel.hidden = false;
  showRecent();
  setTimeout(() => input.focus(), 50);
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
      $('[data-results]').innerHTML = places.map((p) => placeRow(p)).join('');
    } catch (err) {
      if (err.name !== 'AbortError') $('[data-search-note]').textContent = 'Search is not reachable. Check the connection and try again.';
    }
  }, 250);
});

$('[data-search]').addEventListener('click', (e) => {
  const b = e.target.closest('.result');
  if (!b) return;
  const d = b.dataset;
  pickPlace({ lat: Number(d.lat), lon: Number(d.lon), label: d.label, name: d.name || undefined, detail: d.detail });
});

function pickPlace(place) {
  const key = searchFor;
  store.remember(place);
  if (SAVED_KINDS.includes(key)) {
    store.setSaved(key, place);
    toast(`${KIND_NAMES[key]} saved`);
    return back('#/places');
  }
  state[key] = place;
  back('#/book');
  updateRoute();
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

$('[data-search-close]').addEventListener('click', () => back(SAVED_KINDS.includes(searchFor) ? '#/places' : '#/book'));

// ---------- Confirm and send ----------

const confirmModal = $('[data-confirm]');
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
  const phone = store.session()?.phone ?? store.profile().phone;
  if (!cf('phone').value && phone) cf('phone').value = showPhone(phone);
  $('[data-confirm-error]').textContent = '';
  $('[data-confirm-note]').textContent = `Sending opens the booking, written out, in your ${channel} app. Send it from there and Bhejo calls to confirm the driver.`;
  confirmModal.hidden = false;
}

function closeConfirm() {
  confirmModal.hidden = true;
}

confirmForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const phone = normalizePhone(cf('phone').value);
  if (!phone) {
    $('[data-confirm-error]').textContent = 'Enter a 10-digit mobile number, like 98765 43210.';
    cf('phone').setAttribute('aria-invalid', 'true');
    return cf('phone').focus();
  }
  const helper = helperOn();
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
    fare: fare(state.vehicle, state.km, helper).total,
    name: store.profile().name,
    phone,
    notes: cf('notes').value.trim(),
    status: 'requested',
  };
  store.addTrip(trip);
  // Inside the tap, so the browser lets it open.
  sendToBhejo(`Booking request ${trip.ref}`, messageFor(trip));
  cf('notes').value = '';
  cf('phone').value = '';
  state.lastSent = trip;
  go('#/sent', true);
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
for (const el of $$('[data-confirm-close]')) el.addEventListener('click', () => back('#/book'));
$('[data-book]').addEventListener('click', () => go('#/confirm'));
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!confirmModal.hidden) back('#/book');
  else if (!$('[data-search]').hidden) $('[data-search-close]').click();
});

// ---------- Sent ----------

function renderSent() {
  const t = state.lastSent;
  if (!t) return go('#/trips', true);
  $('[data-sent-ref]').textContent = t.ref;
  $('[data-sent-text]').textContent = `It is open in your ${channel} app. Send it from there to book, and Bhejo calls ${showPhone(t.phone)} to confirm the driver.`;
  $('[data-sent-trip]').href = `#/trip/${encodeURIComponent(t.ref)}`;
}
$('[data-sent-again]').addEventListener('click', () => state.lastSent && sendToBhejo(`Booking request ${state.lastSent.ref}`, messageFor(state.lastSent)));

// ---------- Trips ----------

function tripCard(t) {
  const v = VEHICLES[t.vehicle];
  const cancelled = t.status === 'cancelled';
  return `<a class="tripcard ${cancelled ? 'is-cancelled' : ''}" href="#/trip/${encodeURIComponent(t.ref)}">
    <span class="tripcard__top"><span>${escapeHtml(v?.name ?? t.vehicle)} · ${escapeHtml(t.whenText)}</span><strong>${rupees(t.fare)}</strong></span>
    <span class="tripcard__route"><span class="route__dot route__dot--from" aria-hidden="true"></span>${escapeHtml(shortPlace(t.from))}</span>
    <span class="tripcard__route"><span class="route__dot route__dot--to" aria-hidden="true"></span>${escapeHtml(shortPlace(t.to))}</span>
    <span class="tripcard__meta"><span class="state ${cancelled ? '' : 'state--live'}">${cancelled ? 'Cancelled' : 'Requested'}</span> · ${escapeHtml(t.ref)} · ${dateText(t.createdAt)}</span>
  </a>`;
}

function renderTrips() {
  const filter = $('[data-trip-filter] input:checked').value;
  const all = store.trips();
  const trips = filter === 'all' ? all : all.filter((t) => t.status === filter);
  $('[data-trips-empty]').hidden = trips.length > 0;
  $('[data-empty-title]').textContent = all.length ? (filter === 'cancelled' ? 'No cancelled trips' : 'No active trips') : 'No trips yet';
  $('[data-empty-text]').textContent = all.length ? 'Trips show here as their status changes.' : 'Trips you book are kept here, with the fare and the route.';
  $('[data-trips]').innerHTML = trips.map((t) => `<li>${tripCard(t)}</li>`).join('');
}
$('[data-trip-filter]').addEventListener('change', renderTrips);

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
  status.textContent = cancelled ? 'Cancelled' : `Requested · Bhejo calls ${showPhone(t.phone)} to confirm the driver`;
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

function readTheme() {
  try {
    return localStorage.getItem('bhejo-theme');
  } catch {
    return null;
  }
}

function renderAccount() {
  const p = store.profile();
  const phone = store.session()?.phone ?? p.phone;
  $('[data-me-name]').textContent = p.name || 'Add your name';
  $('[data-me-phone]').textContent = phone ? showPhone(phone) : '';
  const n = store.trips().length;
  $('[data-trip-count]').textContent = n ? String(n) : '';
  $(`[data-theme-pick] [value="${readTheme() ?? 'system'}"]`).checked = true;
}

const profileForm = $('[data-profile]');
function renderProfile() {
  const p = store.profile();
  profileForm.elements.name.value = p.name;
  const phone = store.session()?.phone ?? p.phone;
  profileForm.elements.phone.value = phone ? showPhone(phone) : '';
}
profileForm.addEventListener('submit', (e) => {
  e.preventDefault();
  store.saveProfile({ ...store.profile(), name: profileForm.elements.name.value.trim() });
  renderMe();
  toast('Saved');
  back('#/account');
});

const dark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const saved = readTheme();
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

twoTap($('[data-clear]'), 'Clear trips', 'Tap again to clear every trip', () => {
  store.clearTrips();
  renderAccount();
  toast('Trips cleared');
}, $('[data-clear-text]'));

twoTap($('[data-signout]'), 'Sign out', 'Tap again to sign out', () => {
  store.signOut();
  loginPhone.value = '';
  $('[data-login-go]').disabled = true;
  go('#/login', true);
}, $('[data-signout-text]'));

// Saved places.
function renderPlaces() {
  const saved = store.saved();
  $('[data-places]').innerHTML = SAVED_KINDS.map((k) => {
    const p = saved[k];
    return `<li class="place">
      <a class="row" href="#/search/${k}">
        <span class="place__text"><strong>${KIND_NAMES[k]}</strong><small>${p ? escapeHtml(p.label) : 'Not set. Tap to add.'}</small></span>
      </a>
      ${p ? `<button class="textbtn textbtn--danger place__remove" type="button" data-remove-place="${k}">Remove</button>` : ''}
    </li>`;
  }).join('');
}
$('[data-places]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-remove-place]');
  if (!b) return;
  store.setSaved(b.dataset.removePlace, null);
  renderPlaces();
});

// Help: the rate card and answers, written from the same tariff the fares use.
function renderHelp() {
  $('[data-rates] tbody').innerHTML = ORDER.map((id) => {
    const v = VEHICLES[id];
    return `<tr><th scope="row">${escapeHtml(v.name)}</th><td>${rupees(v.base)}</td><td>${rupees(v.perKm)}</td><td>${v.helper ? rupees(v.helper) : '–'}</td></tr>`;
  }).join('');
  $('[data-rates-note]').textContent = `The base fare covers the first ${INCLUDED_KM} km. The per-km rate applies after that, by road.`;
  const mini = VEHICLES.mini;
  const sample = fare('mini', 10, false);
  $('[data-faq-fare]').textContent = `Each vehicle has a base fare that covers the first ${INCLUDED_KM} km, then a rate for every km after that, measured along the road. A loading helper is added when you ask for one. For example, 10 km in a mini truck is ${rupees(mini.base)} plus ${10 - INCLUDED_KM} km at ${rupees(mini.perKm)}, which is ${rupees(sample.total)}.`;
  $('[data-faq-vehicles]').innerHTML = ORDER.map((id) => {
    const v = VEHICLES[id];
    return `<li><strong>${escapeHtml(v.name)}</strong>, up to ${escapeHtml(v.payload)}, ${escapeHtml(v.space)}. ${escapeHtml(v.line)}</li>`;
  }).join('');
  $('[data-mail]').href = `mailto:hello@${BRAND.domain}`;
  $('[data-mail-text]').textContent = `hello@${BRAND.domain}`;
}

// ---------- Install ----------

let installEvent = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
let installDismissed = false;
try {
  installDismissed = sessionStorage.getItem('bhejo-install-dismissed') === '1';
} catch {}

function renderInstall(screen = document.body.dataset.view) {
  const can = !standalone && (installEvent || ios);
  $('[data-install-row]').hidden = !can;
  // The banner only shows on the home screen, never over sign-in or a booking in progress.
  $('[data-install]').hidden = !can || installDismissed || screen !== 'home';
  $('[data-install-text]').textContent = installEvent ? 'Install Bhejo on this phone' : 'To install, tap Share, then Add to Home Screen';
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

// chrome: 'tabs' shows the tab bar, 'back' a back arrow with the title, 'none' a full-screen page.
// gate: 'out' screens are for signed-out visitors; every other screen needs a sign-in.
const SCREENS = {
  welcome: { chrome: 'none', gate: 'out' },
  login: { chrome: 'none', gate: 'out' },
  verify: { chrome: 'none', gate: 'out' },
  name: { chrome: 'none' },
  home: { chrome: 'tabs', tab: 'home', render: renderHome },
  book: { chrome: 'back', title: 'Book a trip', up: '#/home', render: renderBook },
  sent: { chrome: 'none', render: renderSent },
  trips: { chrome: 'tabs', tab: 'trips', title: 'Trips', render: renderTrips },
  trip: { chrome: 'back', title: 'Trip', up: '#/trips' },
  account: { chrome: 'tabs', tab: 'account', title: 'Account', render: renderAccount },
  profile: { chrome: 'back', title: 'Edit profile', up: '#/account', render: renderProfile },
  places: { chrome: 'back', title: 'Saved places', up: '#/account', render: renderPlaces },
  help: { chrome: 'back', title: 'Help and fares', up: '#/account', render: renderHelp },
};
// Overlays sit on a screen: the confirm sheet on Book, search on Book or on Saved places.
const OVERLAYS = { search: true, confirm: true };

// Each history entry remembers how many app screens lie behind it, so Back inside the app never leaves it,
// and screens slide in from the right going forward and from the left going back.
let depth = 0;
let replacing = false;
let shown = null;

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

$('[data-back]').addEventListener('click', () => back(SCREENS[document.body.dataset.view]?.up ?? '#/home'));

/** Where a visitor has to go first, or null when they may see `name`. */
function gateFor(name) {
  if (store.session()) return SCREENS[name]?.gate === 'out' ? '#/home' : null;
  if (!store.onboarded()) return name === 'welcome' ? null : '#/welcome';
  return name === 'login' || name === 'verify' ? null : '#/login';
}

function route() {
  const [, name = '', arg = ''] = location.hash.match(/^#\/([a-z]+)\/?(.*)$/) ?? [];
  const gate = gateFor(name);
  if (gate) return go(gate, true);
  if (!SCREENS[name] && !OVERLAYS[name]) return go('#/home', true);

  const before = depth;
  if (typeof history.state?.depth !== 'number') history.replaceState({ depth: replacing ? depth : depth + 1 }, '');
  depth = history.state.depth;
  const direction = replacing ? 'none' : depth > before ? 'forward' : depth < before ? 'back' : 'none';
  replacing = false;

  const screen = OVERLAYS[name] ? (SAVED_KINDS.includes(arg) ? 'places' : 'book') : name;
  const cfg = SCREENS[screen];

  if (shown !== screen) {
    for (const el of $$('[data-screen]')) el.hidden = el.dataset.screen !== screen;
    const el = $(`[data-screen="${screen}"]`);
    el.classList.remove('is-forward', 'is-back');
    if (shown && direction !== 'none' && !reducedMotion) {
      void el.offsetWidth;
      el.classList.add(direction === 'forward' ? 'is-forward' : 'is-back');
    }
    scroller.scrollTop = 0;
    shown = screen;
  }

  document.body.dataset.view = screen;
  document.body.dataset.chrome = cfg.chrome;
  $('[data-title]').textContent = cfg.title ?? '';
  $('[data-bar-mark]').hidden = screen !== 'home';
  $('[data-bar-me]').hidden = screen !== 'home';
  $('[data-back]').hidden = cfg.chrome !== 'back';
  for (const a of $$('[data-tab]')) {
    if (a.dataset.tab === cfg.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  if (name === 'search') openSearch(decodeURIComponent(arg));
  else closeSearch();
  if (name === 'confirm') openConfirm();
  else closeConfirm();

  cfg.render?.();
  if (screen === 'trip') renderTrip(decodeURIComponent(arg));
  if (screen === 'verify') renderVerify();
  if (screen === 'welcome') requestAnimationFrame(renderWelcome);
  renderInstall(screen);
  if (screen === 'book') {
    mapFor('book');
    if (afterBook) {
      const next = afterBook;
      afterBook = null;
      go(next);
    }
  }
}

addEventListener('hashchange', route);

// ---------- Start ----------

history.replaceState({ depth: 0 }, '');
for (const el of $$('[data-domain]')) el.textContent = BRAND.domain;
for (const el of $$('[data-channel]')) el.textContent = channel;
for (const el of $$('[data-city]')) el.textContent = BRAND.city;
applyTheme();
renderDays();
renderMe();
route();
updateRoute();
setTimeout(hideSplash, reducedMotion ? 300 : 1300);
