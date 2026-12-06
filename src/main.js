import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { VEHICLES, PAINTS, INCLUDED_KM, ORDER, fare, loadAt, fillFor, vehicleForLoad, posForVehicle } from './data.js';
import { BRAND } from './brand.js';
import { ITEMS, PRESETS, MAX_EACH, orderCount, orderKg, orderKey, describeItems, packFor, recommend, whyNot, kgText } from './order.js';
import {
  normalizePhone, showPhone, bookingRef, SLOTS, slotText, whenText, whenProblem, dayValue, bookingMessage, fareLink, readFareLink,
} from './booking.js';
import { icon } from './icons.js';
import { searchPlaces, reversePlace, roadRoute, directionsUrl, createMap } from './trip.js';
import { mountFigures } from './figures.js';
import { createEngine } from './sound.js';
import { createPhoneMap, SAMPLE } from './phone.js';
import { clockAfter, minutesLeft, routeKm } from './scene/logic.js';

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
  // What the visitor listed, item id to how many. While it holds anything it sets the load in place of the slider.
  items: {},
};
let scene = null;
let map = null;
let thumbs = {};

const km1 = (n) => n.toLocaleString('en-IN', { maximumFractionDigits: 1 });
const weight = kgText;
const listed = () => orderCount(state.items) > 0;
const helperOn = (id = state.vehicle) => state.helper && VEHICLES[id].helper > 0;
const lower = (id) => VEHICLES[id].name.toLowerCase();

// The vehicles whose 3D load is the visitor's list, by the list it shows. The others carry their own boxes.
const sceneOrder = {};
// What the load in the selected vehicle is called: the visitor's things are items, the vehicle's own load boxes.
const things = (n) => (sceneOrder[state.vehicle] ? (n === 1 ? 'item' : 'items') : n === 1 ? 'box' : 'boxes');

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

// The fare card's 3D view: the vehicle fills up as the load slider rises, or carries the visitor's list, and the
// helper stands by when added.
function renderCard(kg, helper) {
  const v = VEHICLES[state.vehicle];
  const fill = listed() ? 1 : fillFor(state.vehicle, kg);
  scene?.setCard({ fill, helper });
  const full = fill > 0.9 ? 'full' : fill > 0.6 ? 'about three-quarters full' : fill > 0.35 ? 'about half full' : 'lightly loaded';
  const load = sceneOrder[state.vehicle] ? `carrying ${describeItems(state.items)}` : full;
  $('[data-rig]').setAttribute('aria-label', `${v.name}, ${load}${helper ? ', with a loading helper' : ''}. Drag, or use the left and right arrow keys, to turn it.`);
}

/* ---------- What are you moving: the item list ---------- */

const itemList = $('[data-item-list]');
const presetRow = $('[data-presets]');
const article = (word) => (/^[aeiou]/i.test(word) ? 'an' : 'a');

for (const item of ITEMS) {
  const li = document.createElement('li');
  li.className = 'item';
  li.dataset.item = item.id;
  li.innerHTML = `<span class="item__icon">${icon(item.icon)}</span>
    <span class="item__text"><span class="item__name" id="item-${item.id}">${item.name}</span><span class="item__note">${item.note}</span></span>
    <span class="stepper" role="group" aria-labelledby="item-${item.id}">
      <button type="button" data-step="-1" aria-label="Remove ${article(item.one)} ${item.one}">${icon('minus')}</button>
      <output class="stepper__n" aria-live="polite">0</output>
      <button type="button" data-step="1" aria-label="Add ${article(item.one)} ${item.one}">${icon('plus')}</button>
    </span>`;
  itemList.append(li);
}

for (const preset of PRESETS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.dataset.preset = preset.id;
  b.textContent = preset.name;
  b.setAttribute('aria-pressed', 'false');
  // A quick pick fills the list; pressed again, it empties it.
  b.addEventListener('click', () => setItems(b.getAttribute('aria-pressed') === 'true' ? {} : { ...preset.items }));
  presetRow.append(b);
}

// A change to the list picks the smallest vehicle that takes it all, or the biggest when none does.
function setItems(items) {
  state.items = items;
  renderItems();
  const pick = listed() ? recommend(items) ?? 'truck' : state.vehicle;
  if (pick !== state.vehicle) selectVehicle(pick);
  else renderFare();
}

function renderItems() {
  for (const li of $$('[data-item]', itemList)) {
    const n = state.items[li.dataset.item] ?? 0;
    $('output', li).textContent = n;
    li.classList.toggle('is-on', n > 0);
    // Not disabled, which would drop the focus of a keyboard user who has just stepped down to none.
    $('[data-step="-1"]', li).setAttribute('aria-disabled', n === 0);
    $('[data-step="1"]', li).setAttribute('aria-disabled', n >= MAX_EACH);
  }
  $('[data-items-clear]').hidden = !listed();
  const key = orderKey(state.items);
  for (const b of $$('[data-preset]', presetRow)) {
    b.setAttribute('aria-pressed', orderKey(PRESETS.find((p) => p.id === b.dataset.preset).items) === key);
  }
}

itemList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-step]');
  if (!b || b.getAttribute('aria-disabled') === 'true') return;
  const id = b.closest('[data-item]').dataset.item;
  const n = clamp((state.items[id] ?? 0) + Number(b.dataset.step), 0, MAX_EACH);
  const items = { ...state.items, [id]: n };
  if (!n) delete items[id];
  setItems(items);
});

$('[data-items-clear]').addEventListener('click', () => {
  setItems({});
  presetRow.querySelector('button')?.focus();
});

// Under the vehicle picker: whether the list fits the vehicle picked, and a button for the one that suits it.
function renderFit() {
  const box = $('[data-fit]');
  box.hidden = !listed();
  if (box.hidden) return;
  const id = state.vehicle;
  const best = recommend(state.items);
  let text;
  let alt = null;
  if (best === id) {
    text = `The ${lower(id)} is the smallest vehicle that takes it all.`;
  } else if (best && ORDER.indexOf(id) > ORDER.indexOf(best)) {
    const save = fare(id, state.km, helperOn(id)).total - fare(best, state.km, helperOn(best)).total;
    text = `It all fits. The ${lower(best)} takes it too${save > 0 ? `, for ${rupees(save)} less` : ''}.`;
    alt = best;
  } else if (best) {
    text = `${whyNot(id, state.items)}.`;
    alt = best;
  } else {
    text = `${whyNot('truck', state.items)}. That is more than one trip.`;
    alt = id === 'truck' ? null : 'truck';
  }
  box.classList.toggle('is-alert', !best || ORDER.indexOf(id) < ORDER.indexOf(best));
  set('fit', text);
  const use = $('[data-fit-use]');
  use.hidden = !alt;
  if (alt) {
    use.textContent = `Use the ${lower(alt)}`;
    use.dataset.vehicle = alt;
  }
}

$('[data-fit-use]').addEventListener('click', (e) => selectVehicle(e.currentTarget.dataset.vehicle));

// The scene carries the list in the selected vehicle: what fits of it, or the vehicle's own boxes without a list or
// when nothing on it fits. It is only reloaded when that changes, since reloading starts the loading game over.
function syncScene() {
  if (!scene) return;
  const id = state.vehicle;
  const pack = listed() ? packFor(id, state.items) : null;
  const plan = pack?.placed.length ? pack.placed : null;
  const key = plan ? orderKey(state.items) : '';
  if ((sceneOrder[id] ?? '') === key) return;
  if (key) sceneOrder[id] = key;
  else delete sceneOrder[id];
  scene.setOrder(id, plan);
}

function renderFare() {
  const v = VEHICLES[state.vehicle];
  const helperAllowed = v.helper > 0;
  const helper = helperOn();
  const f = fare(state.vehicle, state.km, helper);
  const extraKm = Math.max(0, state.km - INCLUDED_KM);
  const kg = listed() ? orderKg(state.items) : loadAt(state.pos);

  // A list takes the slider's place: the label, the weight and the line of what is on it.
  const items = listed();
  $('[data-load-label]').hidden = items;
  $('[data-load]').hidden = items;
  $('[data-order-label]').hidden = !items;
  $('[data-order]').hidden = !items;
  out('load').forEach((el) => { el.textContent = weight(kg); });
  set('order-kg', `About ${weight(kg)}`);
  set('order', items ? `${describeItems(state.items)}.` : '');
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
  syncScene();
  renderCard(kg, helper);
  renderFit();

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
  if (Date.now() < blockedUntil) return `That one is under another ${things(1)}. Take the top ones off first.`;
  if (phase === 'arrived') {
    return c.loaded > 0 ? `Unload it: tap ${article(things(1))} ${things(1)}, then tap the ground. Or drag it off.` : 'All unloaded. Send it back to the yard.';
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
  return `Load the order: tap ${article(things(1))} ${things(1)}, then tap the vehicle. Or drag it on.`;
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
  const aboard = `${c.total} ${things(c.total)} aboard`;
  out('deliver-note').forEach((el) => {
    el.textContent = running || !c.total ? '' : !ready ? `Load every ${things(1)} to deliver` : !state.bay ? `${aboard}, ${gate.shut}` : state.doorAsk ? gate.ask : `${aboard}, ${gate.open}`;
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
  set('phone-things', things(2)[0].toUpperCase() + things(2).slice(1));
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
  const boxes = `${c.total} ${things(c.total)}`;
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
  const kg = listed() ? orderKg(state.items) : loadAt(state.pos);
  const ref = bookingRef();
  const message = bookingMessage({
    ref,
    pickup,
    drop,
    when: whenText(when),
    vehicle: v.name,
    moving: listed() ? `${describeItems(state.items)} (about ${weight(kg)})` : `About ${weight(kg)} of goods`,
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
    vehicle: state.vehicle, km: state.km, helper: helperOn(), from: state.from, to: state.to, items: state.items,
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

// Opening a shared fare: the list first, so a vehicle named in the link wins over the one the list would pick.
function openSharedFare() {
  const s = readFareLink(location.search);
  if (s.items) {
    state.items = s.items;
    state.vehicle = recommend(s.items) ?? 'truck';
  }
  if (s.vehicle) state.vehicle = s.vehicle;
  state.pos = posForVehicle(state.vehicle);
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

// The map library is fetched only once the fare section is close to the viewport.
function watchMap() {
  const el = $('[data-map]');
  const io = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    try {
      map = await createMap(el, BRAND.accent);
      map.show(state);
    } catch (err) {
      console.error(err);
      el.closest('.tripmap').classList.add('is-down');
    }
  }, { rootMargin: '600px 0px' });
  io.observe(el);
}

/* ---------- Scroll: hero fades out, showroom controls fade in ---------- */

const hero = $('[data-hero]');
const showroom = $('[data-showroom]');
const nav = $('[data-nav]');
let ticking = false;

function travel() {
  return stageEl.offsetHeight - window.innerHeight;
}

function onScroll() {
  ticking = false;
  const t = travel();
  const p = t > 0 ? clamp(-stageEl.getBoundingClientRect().top / t, 0, 1) : 1;
  const heroO = reducedMotion ? Number(p < 0.3) : 1 - smoothstep(0.03, 0.24, p);
  const showO = reducedMotion ? Number(p > 0.5) : smoothstep(0.5, 0.68, p);
  stageEl.style.setProperty('--hero', heroO.toFixed(3));
  stageEl.style.setProperty('--show', showO.toFixed(3));
  hero.inert = heroO < 0.5;
  showroom.inert = showO < 0.5;
  nav.classList.toggle('is-scrolled', window.scrollY > 8);
}

function requestScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(onScroll);
}

function goToFleet(e) {
  e.preventDefault();
  window.scrollTo({ top: stageEl.offsetTop + travel() * 0.82, behavior: reducedMotion ? 'auto' : 'smooth' });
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
  renderItems();
  renderVehicle();
  renderCargo();
  renderTheme();
  renderPaint();
  for (const el of $$('[data-goto="fleet"]')) el.addEventListener('click', goToFleet);
  window.addEventListener('scroll', requestScroll, { passive: true });
  window.addEventListener('resize', requestScroll);
  onScroll();
  watchMap();
  mountFigures();
  startScene();
}
