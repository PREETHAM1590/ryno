import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import './scroll.css';
import './flair.css';
import './carton.css';
import { VEHICLES, PAINTS, INCLUDED_KM, fare, loadAt, fillFor, vehicleForLoad, posForVehicle } from './data.js';
import { BRAND } from './brand.js';
import {
  normalizePhone, showPhone, bookingRef, SLOTS, slotText, whenText, whenProblem, dayValue, bookingMessage, fareLink, readFareLink,
} from './booking.js';
import { searchPlaces, reversePlace, roadRoute, directionsUrl, createMap } from './trip.js';
import { mountFigures } from './figures.js';
import { mountKpis } from './kpis-view.js';
import { createEngine } from './sound.js';
import { createPhoneMap, SAMPLE } from './phone.js';
import { clockAfter, minutesLeft, routeKm } from './scene/logic.js';
import { smoothScroll } from './smooth.js';
import { mountTicker } from './ticker.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const out = (name) => $$(`[data-out="${name}"]`);
const rupees = (n) => `₹${n.toLocaleString('en-IN')}`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const params = new URLSearchParams(location.search);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Every scroll by mouse or keyboard, and every jump to a section, glides (smooth.js). null on touch screens.
const smooth = params.has('sheet') ? null : smoothScroll(document.scrollingElement);
const stageEl = $('.stage');
const canvas = $('#scene');

const state = {
  vehicle: 'mini',
  paint: 0,
  bay: false,
  lights: false,
  helper: false,
  night: document.documentElement.dataset.theme === 'dark',
  // Boxes aboard the selected vehicle, as last reported by the scene.
  cargo: { loaded: 0, total: 0 },
  // The delivery run, as last reported by the scene.
  run: { phase: 'idle', progress: 0, speed: 0 },
  runSpeed: 1, // 1 is normal, more plays the run faster
  deliveredAt: '',
  tripKm: 0, // length of the run under way
  unloaded: false, // every box taken off at the drop point: the delivery is done
  doorAsk: false, // Deliver was pressed with the door open, so the page asks for it to be shut
  // Load slider position, 0 to 100. The vehicle follows it.
  pos: posForVehicle('mini'),
  km: 12,
  // Where the distance came from: 'sample' until measured, then 'route' or 'typed', or 'shared' from a fare link.
  kmFrom: 'sample',
  from: null,
  to: null,
  line: null,
};
let scene = null;
let map = null;
let thumbs = {};

const km1 = (n) => n.toLocaleString('en-IN', { maximumFractionDigits: 1 });
const weight = (kg) => (kg < 1000 ? `${kg} kg` : `${(kg / 1000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} tonnes`);
const helperOn = () => state.helper && VEHICLES[state.vehicle].helper > 0;

/* ---------- Rendering ---------- */

function renderVehicle() {
  const v = VEHICLES[state.vehicle];
  for (const b of $$('[data-vehicle]')) {
    const on = b.dataset.vehicle === state.vehicle;
    b.setAttribute('aria-checked', on);
    b.tabIndex = on ? 0 : -1;
  }
  for (const key of ['name', 'kind', 'line', 'payload', 'space']) out(key).forEach((el) => { el.textContent = v[key]; });
  out('from').forEach((el) => { el.textContent = rupees(v.base); });
  renderFare();
}

// The fare card's 3D view: the vehicle fills up as the load slider rises, and the helper stands by when added.
function renderCard(kg, helper) {
  const v = VEHICLES[state.vehicle];
  const fill = fillFor(state.vehicle, kg);
  scene?.setCard({ fill, helper });
  const full = fill > 0.9 ? 'full' : fill > 0.6 ? 'about three-quarters full' : fill > 0.35 ? 'about half full' : 'lightly loaded';
  $('[data-rig]').setAttribute('aria-label', `${v.name}, ${full}${helper ? ', with a loading helper' : ''}. Drag, or use the left and right arrow keys, to turn it.`);
}

function renderFare() {
  const v = VEHICLES[state.vehicle];
  const helperAllowed = v.helper > 0;
  const helper = helperOn();
  const f = fare(state.vehicle, state.km, helper);
  const extraKm = Math.max(0, state.km - INCLUDED_KM);
  const kg = loadAt(state.pos);

  out('load').forEach((el) => { el.textContent = weight(kg); });
  out('km-note').forEach((el) => {
    el.textContent = {
      sample: 'A sample distance. Add pickup and drop to measure the real one.',
      route: 'Measured by road between your pickup and drop.',
      typed: 'Typed in by you.',
      shared: 'The distance from the shared fare.',
    }[state.kmFrom];
  });
  out('map-chip').forEach((el) => {
    el.textContent = state.line ? `${km1(state.km)} km by road` : state.from || state.to ? '' : 'Add a pickup and a drop to see the route';
  });
  out('total').forEach((el) => { el.textContent = rupees(f.total); });
  out('base-label').forEach((el) => { el.textContent = `Base fare, first ${INCLUDED_KM} km`; });
  out('base').forEach((el) => { el.textContent = rupees(f.base); });
  out('dist-label').forEach((el) => { el.textContent = `${km1(extraKm)} km at ${rupees(v.perKm)} per km`; });
  out('dist').forEach((el) => { el.textContent = rupees(f.distance); });
  out('help').forEach((el) => { el.textContent = rupees(f.help); });
  out('helper').forEach((el) => {
    el.textContent = helperAllowed ? `${rupees(v.helper)} for loading and unloading` : 'Not needed for a bike';
  });
  $('[data-row="help"]').hidden = !helper;
  renderCard(kg, helper);

  const sw = $('[data-helper]');
  sw.disabled = !helperAllowed;
  sw.setAttribute('aria-checked', helper);

  const range = $('[data-load]');
  range.value = state.pos;
  range.style.setProperty('--pct', `${state.pos}%`);
  range.setAttribute('aria-valuetext', `${weight(kg)}, ${v.name}`);

  const kmInput = $('[data-km]');
  if (document.activeElement !== kmInput) kmInput.value = state.km;

  const osm = $('[data-osm]');
  const routed = Boolean(state.from && state.to);
  osm.hidden = !routed;
  if (routed) osm.href = directionsUrl(state.from, state.to);
}

// The line under the showroom: how many boxes are aboard, and what a drag or tap does right now.
function renderCargo() {
  const c = state.cargo;
  out('cargo-count').forEach((el) => { el.textContent = `${c.loaded} of ${c.total}`; });
  $('[data-cargo-meter]').style.setProperty('--done', c.total ? c.loaded / c.total : 0);
  set('hint', hintText());
  renderRun();
}

// The hint walks the visitor through it: load the order, deliver it, unload it at the drop, head back.
function hintText() {
  const c = state.cargo;
  const phase = state.run.phase;
  if (Date.now() < blockedUntil) return 'That one is under another box. Take the top ones off first.';
  if (phase === 'arrived') {
    return c.loaded > 0 ? 'Unload it: tap a box, then tap the ground. Or drag it off.' : 'All unloaded. Send it back to the yard.';
  }
  if (phase === 'returning') return 'Heading back to the yard for the next order';
  if (phase !== 'idle') return 'On the way. Follow it on the phone.';
  if (c.total && c.loaded === c.total) {
    // Each vehicle closes differently: the bike's box lid, a tailgate, the truck's rear doors. A tap on it shuts it.
    const gate = VEHICLES[state.vehicle].gate;
    if (!state.bay) return `All aboard, ${gate.shut}. Press Deliver.`;
    return state.doorAsk ? `${gate.tap} before it leaves.` : `All aboard. ${gate.tap}, then press Deliver.`;
  }
  if (c.loaded >= 2) return `${c.loaded} in. Load the rest in one go, or keep going by hand.`;
  return 'Load the order: tap a box, then tap the vehicle. Or drag it on.';
}

// A tap on a box that has another box on top of it: the hint says why it would not come out, for a moment.
let blockedUntil = 0;
function onBlocked() {
  blockedUntil = Date.now() + 2600;
  set('hint', hintText());
  setTimeout(() => set('hint', hintText()), 2700);
}

function onCargo(info) {
  state.cargo = info;
  // At the drop point, the last box off finishes the delivery.
  if (state.run.phase === 'arrived' && info.loaded === 0 && !state.unloaded) {
    state.unloaded = true;
    state.deliveredAt = clockAfter(new Date(), 0);
    sound.ping();
    notifyPhone();
  }
  renderCargo();
}

function onBay(open) {
  state.bay = open;
  if (!open) state.doorAsk = false;
  renderCargo();
}

const sound = createEngine();
// The first vehicle's recordings come down once the page has loaded, so the first Deliver sounds at once.
addEventListener('load', () => sound.preload(state.vehicle), { once: true });
const PHASE_TEXT = {
  waiting: 'Starting up',
  driving: 'On the way',
  paused: 'Paused',
  returning: 'Heading back to the yard',
  arrived: 'Delivered',
};

// The Deliver button and the run panel: when a run can start, and how far along it is.
function renderRun() {
  const r = state.run;
  const c = state.cargo;
  const running = r.phase !== 'idle';
  const ready = !running && c.total > 0 && c.loaded === c.total;
  if (!ready) state.doorAsk = false;
  // Deliver can be pressed with the load space open: it then asks for it to be shut, by tapping it on the vehicle.
  $('[data-deliver]').disabled = !ready;
  const gate = VEHICLES[state.vehicle].gate;
  const aboard = `${c.total} ${c.total === 1 ? 'box' : 'boxes'} aboard`;
  out('deliver-note').forEach((el) => {
    el.textContent = running || !c.total ? '' : !ready ? 'Load every box to deliver' : !state.bay ? `${aboard}, ${gate.shut}` : state.doorAsk ? gate.ask : `${aboard}, ${gate.open}`;
    el.classList.toggle('is-alert', ready && state.bay && state.doorAsk);
  });
  $('[data-fill]').hidden = $('[data-quick]').hidden = !(!running && c.loaded >= 2 && c.loaded < c.total);
  $('[data-run]').hidden = !running;
  const left = Math.max(0, state.tripKm * (1 - r.progress));
  const paused = r.phase === 'paused';
  const pause = $('[data-pause]');
  pause.setAttribute('aria-pressed', paused);
  pause.ariaLabel = pause.title = paused ? 'Resume' : 'Pause';
  pause.hidden = r.phase === 'arrived' || r.phase === 'returning';
  // The way back is offered once everything is off at the drop point.
  $('[data-return]').hidden = !(r.phase === 'arrived' && state.unloaded);
  set('hint', hintText());
  for (const b of $$('[data-speed]')) b.setAttribute('aria-pressed', Number(b.dataset.speed) === state.runSpeed);
  for (const b of $$('[data-sound]')) {
    b.setAttribute('aria-pressed', sound.muted);
    b.ariaLabel = b.title = sound.muted ? 'Unmute' : 'Mute';
  }
  if (phoneOpen) renderPhone(left);
}

const set = (key, text) => out(key).forEach((el) => { el.textContent = text; });

// The phone reads like a tracking app: the arrival time in real minutes at the vehicle's average speed in
// town, its speed on the road now, and how far it has to go.
function renderPhone(left) {
  const r = state.run;
  const v = VEHICLES[state.vehicle];
  const now = new Date();
  const mins = minutesLeft(left, v.avgKmh);
  set('phone-clock', clockAfter(now, 0).replace(/ [ap]m$/, ''));
  const there = r.phase === 'arrived' || r.phase === 'returning';
  const c = state.cargo;
  if (there && state.unloaded) {
    set('phone-phase', 'Trip complete');
    set('phone-eta', 'Delivered');
    set('phone-arrive', `at ${state.deliveredAt}`);
  } else if (there) {
    set('phone-phase', 'Arrived at the drop');
    set('phone-eta', 'Unloading');
    set('phone-arrive', `${c.total - c.loaded} of ${c.total} off`);
  } else {
    set('phone-phase', r.phase === 'driving' ? 'On the way to the drop' : PHASE_TEXT[r.phase] ?? '');
    set('phone-eta', `${mins} min`);
    set('phone-arrive', `Arrives ${clockAfter(now, mins)}`);
  }
  $('[data-phone-meter]').style.setProperty('--done', r.progress);
  set('phone-speed', `${Math.round(r.speed * v.topKmh)} km/h`);
  set('phone-left', r.phase === 'arrived' || r.phase === 'returning' ? '0 km' : `${km1(left)} km`);
  set('phone-boxes', String(state.cargo.total));
}

// The scene reports every frame of a run, and the arrival once.
function onDelivery(info) {
  state.run = info;
  // The vehicle sounds its horn on arrival, and the phone says it is there and waiting to be unloaded.
  if (info.event === 'arrived') {
    sound.horn(state.vehicle);
    notifyPhone();
  }
  if (info.phase === 'idle') closePhone();
  else phoneMap?.move(info.progress);
  renderRun();
}

// The receiver's phone: it shows the run on a map, carries the delivered notice, and goes away once the page is scrolled.
const phoneEl = $('[data-phone]');
let phoneMap = null;
let phoneOpen = false;
let noticeAt = null; // scroll position when the notice appeared

async function openPhone() {
  if (phoneOpen) return;
  phoneOpen = true;
  noticeAt = null;
  phoneEl.classList.remove('is-leaving');
  phoneEl.hidden = false;
  $('[data-phone-notice]').hidden = true;
  scene?.setPhone(true);
  document.documentElement.classList.add('is-tracking');
  const v = VEHICLES[state.vehicle];
  phoneEl.dataset.vehicle = state.vehicle;
  set('phone-vehicle', v.name);
  set('phone-plate', v.plate);
  renderRun();
  try {
    phoneMap ??= await createPhoneMap($('[data-phone-map]'), BRAND.accent, { onTap: hearVehicle });
    const sample = phoneMap.show(state.line, state.vehicle, scene?.topView(state.vehicle));
    out('phone-route').forEach((el) => { el.textContent = sample ? 'Sample route' : `${km1(state.tripKm)} km by road`; });
    phoneMap.move(state.run.progress);
  } catch (err) {
    // No map (offline, or tiles blocked): the phone still shows the status and the notice.
    console.error(err);
  }
}

function closePhone() {
  if (!phoneOpen) return;
  phoneOpen = false;
  noticeAt = null;
  scene?.setPhone(false);
  document.documentElement.classList.remove('is-tracking');
  phoneEl.classList.add('is-leaving');
  setTimeout(() => {
    if (!phoneOpen) phoneEl.hidden = true;
  }, 260);
}

// Two notices: "arrived, unload it", then "delivered" once the last box is off. Only the second one lets a scroll
// put the phone away.
function notifyPhone() {
  const c = state.cargo;
  const v = VEHICLES[state.vehicle];
  const boxes = `${c.total} ${c.total === 1 ? 'box' : 'boxes'}`;
  const notice = $('[data-phone-notice]');
  if (state.unloaded) {
    set('phone-notice-title', 'Delivered');
    set('phone-notice', `All ${boxes} unloaded, ${km1(state.tripKm)} km by ${v.name.toLowerCase()} ${v.plate}, at ${state.deliveredAt}`);
    noticeAt = window.scrollY;
  } else {
    set('phone-notice-title', 'Arrived at the drop');
    set('phone-notice', `Unload the ${boxes} to finish the delivery`);
  }
  // Shown afresh, so the second notice slides in like a new one.
  notice.hidden = true;
  requestAnimationFrame(() => { notice.hidden = false; });
}

// A tap on the phone plays the vehicle pulling away.
function hearVehicle() {
  sound.rev(state.vehicle);
}

function renderTheme() {
  $('[data-theme-toggle]').setAttribute('aria-pressed', state.night);
  $('meta[name="theme-color"]').content = state.night ? '#0e0f11' : '#ecedef';
}

function setNight(on) {
  state.night = on;
  document.documentElement.dataset.theme = on ? 'dark' : 'light';
  try {
    localStorage.setItem('bhejo-theme', on ? 'dark' : 'light');
  } catch {
    // Private browsing: the choice simply lasts for this visit.
  }
  // Headlamps follow the time of day.
  state.lights = on;
  scene?.setNight(on);
  scene?.setLights(state.lights);
  renderTheme();
  clearTimeout(repaint);
  repaint = setTimeout(() => scene && showThumbnails(scene.snapshots()), 450);
}

function renderPaint() {
  $$('[data-paints] button').forEach((b, i) => {
    b.setAttribute('aria-checked', i === state.paint);
    b.tabIndex = i === state.paint ? 0 : -1;
  });
  out('paint').forEach((el) => { el.textContent = PAINTS[state.paint].name; });
}

/* ---------- Controls ---------- */

function selectVehicle(id) {
  state.vehicle = id;
  // Picking a vehicle by name moves the load slider into its stretch of the track.
  if (vehicleForLoad(loadAt(state.pos)) !== id) state.pos = posForVehicle(id);
  scene?.select(id);
  sound.preload(id);
  renderVehicle();
}

let repaint = 0;
function selectPaint(i) {
  state.paint = i;
  scene?.setPaint(PAINTS[i].paint, PAINTS[i].ink);
  renderPaint();
  // The still images in the picker and the fare card follow the new paint.
  clearTimeout(repaint);
  repaint = setTimeout(() => scene && showThumbnails(scene.snapshots()), 200);
}

function showThumbnails(next) {
  thumbs = next;
  for (const img of $$('[data-thumb]')) img.src = thumbs[img.dataset.thumb];
}

// Arrow keys move through a radio group, as they do in a native one.
function rovingRadios(group, onPick) {
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    const items = $$('[role="radio"]', group);
    const next = items[(items.indexOf(document.activeElement) + step + items.length) % items.length];
    e.preventDefault();
    next.focus();
    onPick(next);
  });
}

for (const group of $$('[data-vehicle-group]')) {
  group.addEventListener('click', (e) => {
    const b = e.target.closest('[data-vehicle]');
    if (b) selectVehicle(b.dataset.vehicle);
  });
  rovingRadios(group, (b) => selectVehicle(b.dataset.vehicle));
}

const paintRow = $('[data-paints]');
PAINTS.forEach((p, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-label', p.name);
  b.style.setProperty('--swatch', p.paint);
  b.addEventListener('click', () => selectPaint(i));
  paintRow.append(b);
});
rovingRadios(paintRow, (b) => selectPaint($$('button', paintRow).indexOf(b)));

$('[data-deliver]').addEventListener('click', () => {
  if (!scene) return;
  // The run follows the route drawn in the fare card, or the sample route the phone shows without one.
  state.tripKm = state.line?.length > 1 ? state.km : routeKm(SAMPLE);
  // The load space has to be shut before it leaves: the note and the hint ask for a tap on it, with a shake.
  if (state.bay) {
    state.doorAsk = true;
    renderRun();
    for (const el of [...out('deliver-note'), $('[data-hint]')]) {
      el.classList.remove('is-asking');
      void el.offsetWidth; // restart the shake on every press
      el.classList.add('is-asking');
    }
    return;
  }
  state.unloaded = false;
  // The scene checks that every box is aboard. Sound starts inside the click, as browsers require.
  if (!scene.deliver()) return;
  sound.start(state.vehicle);
  openPhone();
});
$('[data-pause]').addEventListener('click', () => scene?.togglePause());
$('[data-fill]').addEventListener('click', () => scene?.loadAll());
for (const b of $$('[data-speed]')) {
  b.addEventListener('click', () => {
    state.runSpeed = Number(b.dataset.speed);
    scene?.setRunSpeed(state.runSpeed);
    renderRun();
  });
}
$('[data-return]').addEventListener('click', () => scene?.returnToYard());
for (const b of $$('[data-sound]')) {
  b.addEventListener('click', () => {
    sound.toggleMute();
    renderRun();
  });
}

// The phone floats: drag its frame to move it anywhere on screen, tap it to hear the vehicle.
// The map and the buttons keep their own gestures. The map's tap is handled by Leaflet, which ignores drags.
const phoneShift = { x: 0, y: 0 };
let phoneDrag = null;
phoneEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('[data-phone-map], button')) return;
  phoneDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: { ...phoneShift }, moved: false };
  phoneEl.setPointerCapture(e.pointerId);
});
phoneEl.addEventListener('pointermove', (e) => {
  if (!phoneDrag || e.pointerId !== phoneDrag.id) return;
  const dx = e.clientX - phoneDrag.x;
  const dy = e.clientY - phoneDrag.y;
  if (!phoneDrag.moved && Math.hypot(dx, dy) < 6) return;
  phoneDrag.moved = true;
  phoneEl.classList.add('is-dragging');
  // Kept fully on screen, 8 px from every edge.
  const r = phoneEl.getBoundingClientRect();
  const left = r.left - phoneShift.x;
  const top = r.top - phoneShift.y;
  const fit = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  phoneShift.x = fit(phoneDrag.from.x + dx, 8 - left, innerWidth - 8 - r.width - left);
  phoneShift.y = fit(phoneDrag.from.y + dy, 8 - top, innerHeight - 8 - r.height - top);
  phoneEl.style.setProperty('--dx', `${phoneShift.x}px`);
  phoneEl.style.setProperty('--dy', `${phoneShift.y}px`);
});
const dropPhone = (e) => {
  if (!phoneDrag || e.pointerId !== phoneDrag.id) return;
  const tapped = !phoneDrag.moved && e.type === 'pointerup';
  phoneDrag = null;
  phoneEl.classList.remove('is-dragging');
  if (tapped) hearVehicle();
};
phoneEl.addEventListener('pointerup', dropPhone);
phoneEl.addEventListener('pointercancel', dropPhone);
window.addEventListener(
  'scroll',
  () => {
    if (noticeAt !== null && Math.abs(window.scrollY - noticeAt) > 40) closePhone();
  },
  { passive: true },
);
$('[data-theme-toggle]').addEventListener('click', () => setNight(!state.night));

$('[data-load]').addEventListener('input', (e) => {
  state.pos = Number(e.target.value);
  const id = vehicleForLoad(loadAt(state.pos));
  if (id !== state.vehicle) selectVehicle(id);
  else renderFare();
});

$('[data-km]').addEventListener('input', (e) => {
  const km = Number(e.target.value);
  if (!(km > 0)) return;
  state.km = Math.min(km, 2500);
  state.kmFrom = 'typed';
  state.line = null;
  map?.show(state);
  renderFare();
});

$('[data-helper]').addEventListener('click', () => {
  state.helper = !state.helper;
  renderFare();
});

/* ---------- Trip: pickup, drop, route and map ---------- */

const tripStatus = (text) => out('trip-status').forEach((el) => { el.textContent = text; });
let routing = null;

async function updateTrip() {
  routing?.abort();
  state.line = null;
  if (state.kmFrom === 'route') state.kmFrom = 'sample';
  map?.show(state);
  renderFare();
  if (!state.from || !state.to) return;

  routing = new AbortController();
  tripStatus('Measuring the road route…');
  try {
    const route = await roadRoute(state.from, state.to, routing.signal);
    state.km = route.km;
    state.kmFrom = 'route';
    state.line = route.line;
    tripStatus('');
  } catch (err) {
    if (err.name === 'AbortError') return;
    tripStatus('Could not measure the route just now. Type the distance and the fare still works.');
  }
  map?.show(state);
  renderFare();
}

// A text field with place suggestions, following the ARIA combobox pattern.
function placeField(key) {
  const root = $(`[data-place="${key}"]`);
  const input = $('input', root);
  const list = $('[role="listbox"]', root);
  let items = [];
  let active = -1;
  let timer = 0;
  let lookup = null;

  function render(empty = false) {
    list.replaceChildren(...items.map((place, i) => {
      const li = document.createElement('li');
      li.id = `${input.id}-opt-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', i === active);
      li.dataset.index = i;
      li.append(place.name);
      if (place.detail) li.append(Object.assign(document.createElement('small'), { textContent: place.detail }));
      return li;
    }));
    if (empty) list.append(Object.assign(document.createElement('li'), { className: 'place__empty', textContent: 'No match. Try an area or a landmark nearby.' }));
    list.hidden = !items.length && !empty;
    input.setAttribute('aria-expanded', !list.hidden);
    if (active >= 0) input.setAttribute('aria-activedescendant', `${input.id}-opt-${active}`);
    else input.removeAttribute('aria-activedescendant');
  }

  function close() {
    clearTimeout(timer);
    lookup?.abort();
    items = [];
    active = -1;
    render();
  }

  function set(place) {
    close();
    input.value = place?.label ?? '';
    state[key] = place;
    updateTrip();
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    lookup?.abort();
    if (state[key]) {
      state[key] = null;
      updateTrip();
    }
    const query = input.value.trim();
    if (query.length < 3) return close();
    timer = setTimeout(async () => {
      lookup = new AbortController();
      try {
        items = await searchPlaces(query, lookup.signal);
        active = -1;
        tripStatus('');
        render(!items.length);
      } catch (err) {
        if (err.name === 'AbortError') return;
        close();
        tripStatus('Place search is not answering just now. Type the distance and the fare still works.');
      }
    }, 280);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !list.hidden) {
      e.preventDefault();
      return close();
    }
    if (!items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      render();
      $(`#${input.id}-opt-${active}`).scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      set(items[Math.max(active, 0)]);
    }
  });

  // Keep focus in the field while a suggestion is being pressed.
  list.addEventListener('pointerdown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => {
    const li = e.target.closest('[data-index]');
    if (li) set(items[Number(li.dataset.index)]);
  });
  input.addEventListener('blur', close);

  return { set };
}

const fromField = placeField('from');
const toField = placeField('to');

/* ---------- Booking and sharing ---------- */

const bookDialog = $('[data-book-dialog]');
const bookForm = $('[data-book-form]');
const field = (name) => bookForm.elements.namedItem(name);
let booking = null; // the last booking sent: its reference and message

// Copies text, with the old way as a fallback for pages served without HTTPS, where the clipboard API is missing.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

// Says something in a button for a moment, then puts its label back.
const flashing = new Map();
function flash(key, text, label) {
  set(key, text);
  clearTimeout(flashing.get(key));
  flashing.set(key, setTimeout(() => set(key, label), 2400));
}

const tripLine = () => {
  const total = fare(state.vehicle, state.km, helperOn()).total;
  return `${VEHICLES[state.vehicle].name} · ${km1(state.km)} km · ${rupees(total)} estimated`;
};

// Pickup windows for the chosen day. Today's are the ones not yet begun.
function renderSlots() {
  const select = $('[data-book-slots]');
  const keep = select.value;
  const now = new Date();
  const today = field('day').value === dayValue(now);
  select.replaceChildren(...SLOTS.filter((h) => !today || h > now.getHours()).map((h) => new Option(slotText(h), h)));
  if ([...select.options].some((o) => o.value === keep)) select.value = keep;
}

function openBooking() {
  // The trip's places fill the address fields, unless the visitor has written in them since.
  for (const [name, place] of [['pickup', state.from], ['drop', state.to]]) {
    const input = field(name);
    if (!input.value || input.value === input.dataset.filled) input.value = input.dataset.filled = place?.label ?? '';
  }
  const now = new Date();
  const day = field('day');
  day.min = dayValue(now);
  day.max = dayValue(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30));
  // Today, or tomorrow once today's last window has begun.
  if (!day.value || day.value < day.min) {
    day.value = dayValue(new Date(now.getFullYear(), now.getMonth(), now.getDate() + (now.getHours() >= SLOTS.at(-1) ? 1 : 0)));
  }
  renderSlots();
  set('book-trip', tripLine());
  $('[data-book-send]').textContent = BRAND.whatsapp ? 'Send on WhatsApp' : 'Send by email';
  set('book-how', BRAND.whatsapp
    ? 'This opens WhatsApp with the booking written out. Nothing is sent until you press send there.'
    : `This opens your email app with the booking written out to hello@${BRAND.domain}. Nothing is sent until you press send there.`);
  $('[data-book-error]').textContent = '';
  for (const el of bookForm.elements) el.removeAttribute('aria-invalid');
  bookForm.hidden = false;
  $('[data-book-done]').hidden = true;
  bookDialog.showModal();
}

function sendBooking(e) {
  e.preventDefault();
  const fail = (text, input) => {
    $('[data-book-error]').textContent = text;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  };
  for (const el of bookForm.elements) el.removeAttribute('aria-invalid');
  const pickup = field('pickup').value.trim();
  const drop = field('drop').value.trim();
  if (!pickup) return fail('Add the pickup address.', field('pickup'));
  if (!drop) return fail('Add the drop address.', field('drop'));
  const when = field('when').value === 'later' ? { day: field('day').value, slot: Number(field('slot').value) } : { now: true };
  const problem = whenProblem(when);
  if (problem) return fail(problem, field('day'));
  const phone = normalizePhone(field('phone').value);
  if (!phone) return fail('Enter a 10-digit mobile number, like 98765 43210.', field('phone'));

  const v = VEHICLES[state.vehicle];
  const kg = loadAt(state.pos);
  const ref = bookingRef();
  const message = bookingMessage({
    ref,
    pickup,
    drop,
    when: whenText(when),
    vehicle: v.name,
    moving: `About ${weight(kg)} of goods`,
    helper: helperOn(),
    km: km1(state.km),
    fare: rupees(fare(state.vehicle, state.km, helperOn()).total),
    name: field('name').value.trim(),
    phone: showPhone(phone),
    notes: field('notes').value.trim(),
    route: state.from && state.to ? directionsUrl(state.from, state.to) : '',
  });
  booking = { ref, message };
  // Inside the click, so the browser lets it open.
  if (BRAND.whatsapp) window.open(`https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
  else location.href = `mailto:hello@${BRAND.domain}?subject=${encodeURIComponent(`Booking request ${ref}`)}&body=${encodeURIComponent(message)}`;

  set('book-ref', ref);
  set('book-sent', BRAND.whatsapp
    ? 'It is written out in WhatsApp. Send it there to book the trip, and quote the reference if you write again.'
    : `It is written out in your email app, to hello@${BRAND.domain}. Send it from there to book the trip. If no email app opened, copy the booking and send it from any email account.`);
  bookForm.hidden = true;
  $('[data-book-done]').hidden = false;
  $('[data-book-done-title]').focus();
}

$('[data-book]').addEventListener('click', openBooking);
bookForm.addEventListener('submit', sendBooking);
bookForm.addEventListener('change', (e) => {
  if (e.target.name === 'when') $('[data-book-later]').hidden = e.target.value !== 'later';
  if (e.target.name === 'day') renderSlots();
});
bookForm.addEventListener('input', (e) => e.target.removeAttribute('aria-invalid'));
for (const b of $$('[data-book-close]')) b.addEventListener('click', () => bookDialog.close());
// A press on the dimmed page around the dialog closes it too.
bookDialog.addEventListener('click', (e) => {
  if (e.target === bookDialog) bookDialog.close();
});
$('[data-book-copy]').addEventListener('click', async () => {
  if (booking) flash('book-copy', (await copyText(booking.message)) ? 'Copied' : 'Could not copy', 'Copy the booking');
});

// A link that opens this fare card set up the same way. Phones get the share sheet; elsewhere it is copied, or put
// in the address bar when even that fails.
$('[data-share]').addEventListener('click', async () => {
  const url = fareLink(`${location.origin}${location.pathname}`, {
    vehicle: state.vehicle, km: state.km, helper: helperOn(), from: state.from, to: state.to,
  });
  const text = `${tripLine()}, on ${BRAND.name}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: `${BRAND.name} fare`, text, url });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // the share sheet was closed
    }
  }
  if (await copyText(url)) return flash('share', 'Link copied', 'Share this fare');
  history.replaceState(null, '', url);
  flash('share', 'Copy the link from the address bar', 'Share this fare');
});

// The download buttons go to the app's own store pages once brand.js has them. Until then Google Play opens
// the web app at /app/, which installs to the home screen.
for (const a of $$('[data-store]')) {
  const url = BRAND.apps?.[a.dataset.store];
  if (!url) continue;
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
}

// Opening a shared fare: the vehicle, with the load slider in its range, the helper, the distance and the places.
function openSharedFare() {
  const s = readFareLink(location.search);
  if (s.vehicle) {
    state.vehicle = s.vehicle;
    state.pos = posForVehicle(s.vehicle);
  }
  if (s.helper) state.helper = true;
  if (s.km) {
    state.km = s.km;
    state.kmFrom = 'shared';
  }
  // Each place sets its field and routes again once both are in.
  if (s.from) fromField.set(s.from);
  if (s.to) toField.set(s.to);
}

$('[data-locate]').addEventListener('click', (e) => {
  const button = e.currentTarget;
  if (!navigator.geolocation) return tripStatus('This browser cannot share its location. Type the pickup instead.');
  button.disabled = true;
  tripStatus('Finding where you are…');
  navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      const here = { lat: coords.latitude, lon: coords.longitude };
      let label = `My location (${here.lat.toFixed(4)}, ${here.lon.toFixed(4)})`;
      try {
        label = (await reversePlace(here.lat, here.lon))?.label ?? label;
      } catch {
        // The coordinates alone are enough to route from.
      }
      button.disabled = false;
      tripStatus('');
      fromField.set({ ...here, label });
    },
    (err) => {
      button.disabled = false;
      tripStatus(err.code === err.PERMISSION_DENIED
        ? 'Location is blocked for this site. Type the pickup instead.'
        : 'Could not find your location. Type the pickup instead.');
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
});

// The map library is fetched once the page has settled and the browser is idle, so setting it up never
// stalls a scroll; or sooner, if the visitor reaches the fare section first.
function watchMap() {
  const el = $('[data-map]');
  let started = false;
  async function start() {
    if (started) return;
    started = true;
    io.disconnect();
    try {
      map = await createMap(el, BRAND.accent);
      map.show(state);
    } catch (err) {
      console.error(err);
      el.closest('.tripmap').classList.add('is-down');
    }
  }
  const io = new IntersectionObserver(([entry]) => entry.isIntersecting && start(), { rootMargin: '600px 0px' });
  io.observe(el);
  const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 200));
  setTimeout(() => idle(start, { timeout: 4000 }), 3000);
}

/* ---------- Scroll: hero fades out, showroom controls fade in ---------- */

const hero = $('[data-hero]');
const showroom = $('[data-showroom]');
const nav = $('[data-nav]');
let ticking = false;

// Where the stage sits, measured when the page changes size rather than on every scroll: reading layout
// right after writing styles would make the browser lay the page out again in the middle of each frame.
const stageBox = { top: 0, height: 0 };
function measureStage() {
  stageBox.top = stageEl.getBoundingClientRect().top + window.scrollY;
  stageBox.height = stageEl.offsetHeight;
}

function travel() {
  return stageBox.height - window.innerHeight;
}

let shownHero = '';
let shownShow = '';
function onScroll() {
  ticking = false;
  const t = travel();
  const p = t > 0 ? clamp((window.scrollY - stageBox.top) / t, 0, 1) : 1;
  const heroO = (reducedMotion ? Number(p < 0.3) : 1 - smoothstep(0.03, 0.24, p)).toFixed(3);
  const showO = (reducedMotion ? Number(p > 0.5) : smoothstep(0.5, 0.68, p)).toFixed(3);
  // Only what changed: past the stage both hold still, and the page has nothing to restyle.
  if (heroO !== shownHero) {
    shownHero = heroO;
    stageEl.style.setProperty('--hero', heroO);
    hero.inert = Number(heroO) < 0.5;
  }
  if (showO !== shownShow) {
    shownShow = showO;
    stageEl.style.setProperty('--show', showO);
    showroom.inert = Number(showO) < 0.5;
  }
  nav.classList.toggle('is-scrolled', window.scrollY > 8);
}

function requestScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(onScroll);
}

function goToFleet(e) {
  e.preventDefault();
  const top = stageBox.top + travel() * 0.82;
  if (smooth) smooth.to(top);
  else window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
  history.replaceState(null, '', '#fleet');
}

/* ---------- Boot ---------- */

async function fontsReady() {
  // The 3D liveries are drawn with the brand typeface, so it has to be loaded first.
  const load = document.fonts.load('800 expanded 64px "Archivo Variable"');
  await Promise.race([load, new Promise((r) => setTimeout(r, 2500))]);
}

async function startScene() {
  try {
    await fontsReady();
    const { initStage } = await import('./scene/index.js');
    scene = initStage(canvas, {
      stage: stageEl,
      reducedMotion,
      rig: $('[data-rig]'),
      onThumbnails: showThumbnails,
      onCargo,
      onBay,
      onBlocked,
      onDelivery,
    });
    // Apply anything the visitor changed while the scene was loading.
    if (state.vehicle !== scene.selected) scene.select(state.vehicle);
    scene.setPaint(PAINTS[state.paint].paint, PAINTS[state.paint].ink);
    scene.setBay(state.bay);
    scene.setNight(state.night);
    scene.setLights(state.lights);
    renderFare();
    if (state.night) showThumbnails(scene.snapshots());
    stageEl.addEventListener('stage-grab', () => stageEl.classList.add('has-grabbed'), { once: true });
    canvas.addEventListener('scene-ready', () => stageEl.classList.add('is-ready'), { once: true });
  } catch (err) {
    console.error(err);
    document.documentElement.classList.add('no-webgl');
  }
}

if (params.has('sheet')) {
  document.documentElement.classList.add('is-sheet');
  await fontsReady();
  const { initSheet } = await import('./scene/sheet.js');
  initSheet(canvas, params);
} else {
  state.lights = state.night;
  openSharedFare();
  renderVehicle();
  renderCargo();
  renderTheme();
  renderPaint();
  for (const el of $$('[data-goto="fleet"]')) el.addEventListener('click', goToFleet);
  window.addEventListener('scroll', requestScroll, { passive: true });
  window.addEventListener('resize', requestScroll);
  new ResizeObserver(() => {
    measureStage();
    requestScroll();
  }).observe(document.body);
  measureStage();
  onScroll();
  watchMap();
  mountFigures();
  startScene();
}

// In-page links (the nav, Get a fare, skip to content) glide to their section with the same easing as the
// wheel, then hand focus to it for keyboard users.
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#"]');
  if (!smooth || !a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const id = a.getAttribute('href').slice(1);
  const target = id && document.getElementById(id);
  if (!target) return;
  e.preventDefault();
  const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  smooth.to(id === 'top' ? 0 : target.getBoundingClientRect().top + window.scrollY - margin);
  history.pushState(null, '', `#${id}`);
  if (!target.matches('a, button, input, select, textarea, [tabindex]')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
});

// Section headlines rise a word at a time as they scroll in (scroll.css). Each word goes in its own mask;
// line breaks and spacing stay as written, and the words still read as one heading.
for (const h of document.querySelectorAll('.route h2, .kpis h2, .fares h2, .services h2, .closing h2')) {
  let i = 0;
  for (const node of [...h.childNodes]) {
    if (node.nodeType !== Node.TEXT_NODE) continue;
    const words = document.createDocumentFragment();
    for (const part of node.textContent.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        words.append(part);
        continue;
      }
      const mask = document.createElement('span');
      mask.className = 'word';
      const word = document.createElement('span');
      word.textContent = part;
      word.style.setProperty('--i', i++);
      mask.append(word);
      words.append(mask);
    }
    node.replaceWith(words);
  }
  h.classList.add('is-split');
}

// Key figures, from sample data (kpis.js, kpis-view.js).
const kpisEl = $('[data-kpis]');
if (kpisEl) mountKpis(kpisEl, { reducedMotion });

// The ticker between the fleet and How it works (ticker.js, flair.css).
const tickerEl = $('[data-ticker]');
if (tickerEl) mountTicker(tickerEl);

// The app in your pocket: the phone and the buttons beside it open the app. On the way, the phone on screen
// is named for the page transition, so it grows into the app's own phone (styles.css, app.css).
const pocket = $('[data-pocket]');
for (const a of $$('[data-pocket-go]')) {
  a.addEventListener('click', (e) => {
    if (!pocket || a.target === '_blank' || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const box = pocket.getBoundingClientRect();
    if (box.bottom > 0 && box.top < window.innerHeight) pocket.classList.add('is-leaving');
  });
}
// Coming back with the browser's Back button: the phone is an ordinary phone again.
window.addEventListener('pageshow', () => pocket?.classList.remove('is-leaving'));

// Open the app, and tapping the phone, pack the website into a carton: its flaps fold shut over the page and it is taped
// here, and the app, on arrival, opens it (carton.css, app/index.html). The flag tells the app to.
let packing = false;
for (const a of $$('[data-carton]')) {
  a.addEventListener('click', (e) => {
    if (reducedMotion || packing || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    packing = true;
    try {
      sessionStorage.setItem('bhejo-carton', '1');
    } catch {}
    const box = document.createElement('div');
    box.className = 'carton carton--close';
    box.setAttribute('aria-hidden', 'true');
    const face = '<div class="carton__face"><span class="carton__stamp"><span class="carton__mark">bhejo<span>.</span></span><span class="carton__line">Goods delivery in Bengaluru</span></span></div><span class="carton__tape"></span>';
    box.innerHTML = `<div class="carton__flap carton__flap--l">${face}</div><div class="carton__flap carton__flap--r">${face}</div>`;
    document.body.append(box);
    // Off once the tape is down (the last animation to finish).
    box.querySelector('.carton__flap--r .carton__tape').addEventListener('animationend', () => location.assign(a.href), { once: true });
  });
}
// The carton already covers the page, so no cross-fade on the way out: the carton is the transition.
window.addEventListener('pageswap', (e) => {
  if (packing) e.viewTransition?.skipTransition();
});
window.addEventListener('pageshow', () => {
  packing = false;
  document.querySelector('.carton')?.remove();
});

// Which way the page is scrolling, for the van on the road under the nav (scroll.css): it turns round to face
// the way it drives. A few pixels either way are ignored, so a small wobble does not spin it.
{
  let lastY = scrollY;
  addEventListener('scroll', () => {
    const y = scrollY;
    if (Math.abs(y - lastY) < 6) return;
    const dir = y > lastY ? 'down' : 'up';
    if (document.documentElement.dataset.scrollDir !== dir) document.documentElement.dataset.scrollDir = dir;
    lastY = y;
  }, { passive: true });
}
