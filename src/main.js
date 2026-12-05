import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { VEHICLES, PAINTS, INCLUDED_KM, fare, loadAt, fillFor, vehicleForLoad, posForVehicle } from './data.js';
import { BRAND } from './brand.js';
import { searchPlaces, reversePlace, roadRoute, directionsUrl, createMap } from './trip.js';
import { mountFigures } from './figures.js';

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
  // The loading game in the showroom, as last reported by the scene.
  game: { on: false, done: false, loaded: 0, total: 0, seconds: 0 },
  // Load slider position, 0 to 100. The vehicle follows it.
  pos: posForVehicle('mini'),
  km: 12,
  // Where the distance came from: 'sample' until measured, then 'route' or 'typed'.
  kmFrom: 'sample',
  from: null,
  to: null,
  line: null,
};
let scene = null;
let map = null;
let thumbs = {};
let lightsTouched = false;

const km1 = (n) => n.toLocaleString('en-IN', { maximumFractionDigits: 1 });
const weight = (kg) => (kg < 1000 ? `${kg} kg` : `${(kg / 1000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} tonnes`);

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
  out('bay').forEach((el) => { el.textContent = state.bay ? v.bayClose : v.bayOpen; });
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
  const helper = state.helper && helperAllowed;
  const f = fare(state.vehicle, state.km, helper);
  const extraKm = Math.max(0, state.km - INCLUDED_KM);
  const kg = loadAt(state.pos);

  out('load').forEach((el) => { el.textContent = weight(kg); });
  out('km-note').forEach((el) => {
    el.textContent = {
      sample: 'A sample distance. Add pickup and drop to measure the real one.',
      route: 'Measured by road between your pickup and drop.',
      typed: 'Typed in by you.',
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

  const subject = `Booking: ${v.name}, ${km1(state.km)} km`;
  const body = [
    `Vehicle: ${v.name}`,
    `Load: about ${weight(kg)}`,
    `Pickup: ${state.from?.label ?? ''}`,
    `Drop: ${state.to?.label ?? ''}`,
    `Distance: ${km1(state.km)} km`,
    `Loading helper: ${helper ? 'Yes' : 'No'}`,
    `Estimated fare: ${rupees(f.total)}`,
    routed ? `Route: ${directionsUrl(state.from, state.to)}` : '',
    '',
    'When:',
  ].filter((line, i, all) => line || i >= all.length - 2).join('\n');
  $('[data-book]').href = `mailto:hello@${BRAND.domain}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function renderToggles() {
  for (const b of $$('[data-toggle]')) b.setAttribute('aria-pressed', state[b.dataset.toggle]);
  out('bay').forEach((el) => { el.textContent = state.bay ? VEHICLES[state.vehicle].bayClose : VEHICLES[state.vehicle].bayOpen; });
  // While boxes are going aboard the load bay stays open.
  $('[data-toggle="bay"]').disabled = state.game.on;
}

function renderGame() {
  const g = state.game;
  const active = g.on || g.done;
  $('[data-game]').hidden = !active;
  stageEl.classList.toggle('is-loading', active);
  $('[data-game-toggle]').setAttribute('aria-pressed', g.on);
  out('game-tile').forEach((el) => { el.textContent = g.on ? 'Stop loading' : 'Load it yourself'; });
  out('game-status').forEach((el) => {
    el.textContent = g.done
      ? `All aboard in ${g.seconds.toFixed(1)} seconds.`
      : g.loaded ? 'Keep going.' : 'Tap a box to put it aboard.';
  });
  out('game-count').forEach((el) => { el.textContent = `${g.loaded} of ${g.total}`; });
  $('[data-game-meter]').style.setProperty('--done', g.total ? g.loaded / g.total : 0);
  $('[data-game-next]').hidden = g.done;
  $('[data-game-all]').hidden = g.done;
  $('[data-game-again]').hidden = !g.done;
  renderToggles();
}

let closing = 0;
function onGame(info) {
  const was = state.game.on || state.game.done;
  state.game = info;
  clearTimeout(closing);
  if (info.on) state.bay = true;
  // Stopped part-way: everything goes back aboard and the bay shuts.
  if (was && !info.on && !info.done) closeBay();
  // Finished: let the last box land, then shut the bay on it.
  if (info.done) closing = setTimeout(closeBay, 900);
  renderGame();
}

function closeBay() {
  state.bay = false;
  scene?.setBay(false);
  renderToggles();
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
  // Headlamps follow the time of day until the visitor takes the switch themselves.
  if (!lightsTouched) state.lights = on;
  scene?.setNight(on);
  scene?.setLights(state.lights);
  renderTheme();
  renderToggles();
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

for (const b of $$('[data-toggle]')) {
  b.addEventListener('click', () => {
    const key = b.dataset.toggle;
    state[key] = !state[key];
    if (key === 'bay') scene?.setBay(state.bay);
    if (key === 'lights') {
      lightsTouched = true;
      scene?.setLights(state.lights);
    }
    renderToggles();
  });
}

$('[data-game-toggle]').addEventListener('click', () => {
  if (!scene) return;
  if (state.game.on) scene.stopGame();
  else {
    scene.startGame();
    // Keyboard players load with Space, so the view takes focus as the game starts.
    canvas.focus({ preventScroll: true });
  }
});
$('[data-game-next]').addEventListener('click', () => scene?.loadNext());
$('[data-game-all]').addEventListener('click', () => scene?.loadAll());
$('[data-game-again]').addEventListener('click', () => scene?.startGame());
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
placeField('to');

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
      onGame,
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
  renderVehicle();
  renderGame();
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
