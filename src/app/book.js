// Booking: place search, the pickup, up to two stops and the drop with the details of each, the vehicle, what is
// being sent, the helper and the time, then the review with the fare and how to pay, which places the trip.
import { VEHICLES, ORDER, INCLUDED_KM, fare } from '../data.js';
import { normalizePhone, showPhone, bookingRef, SLOTS, slotText, whenText, whenProblem, dayValue } from '../booking.js';
import { searchPlaces, reversePlace, roadRoute, roadRouteThrough } from '../trip.js';
import { etaMinutes, minutesText, thinLine } from './store.js';
import { demoDriver, demoStart } from './dispatch.js';
import { vehiclePicture } from './renders.js';
import {
  $, $$, store, rupees, km1, escapeHtml, shortPlace, toast, factsHtml, mapFor, go, back, SCREENS, OVERLAYS, roamNear,
} from './ui.js';

export const GOODS = ['Household items', 'Furniture', 'Electronics', 'Food and groceries', 'Documents and parcels', 'Building material', 'Other'];
const MAX_POINTS = 4;

export const book = {
  points: [null, null], // { place, house, landmark, contact: { name, phone } } or null
  km: null,
  line: null,
  routing: false,
  failed: false,
  vehicle: 'mini',
  goods: 'Household items',
  helper: false,
  when: { now: true },
  pay: 'cash',
};

export const pointKind = (i, n) => (i === 0 ? 'pickup' : i === n - 1 ? 'drop' : 'stop');
const pointName = (i, n) => (i === 0 ? 'Pickup' : i === n - 1 ? 'Drop' : `Stop ${i}`);
const helperOn = () => book.helper && VEHICLES[book.vehicle].helper > 0;
const me = () => ({ name: store.profile().name, phone: store.session()?.phone ?? '' });
const allSet = () => book.points.every(Boolean);

export function contactLine(pt) {
  const bits = [pt.house, pt.landmark].filter(Boolean).join(', ');
  const who = pt.contact?.phone ? `${pt.contact.name ? `${pt.contact.name} · ` : ''}${showPhone(pt.contact.phone)}` : '';
  return [bits, who].filter(Boolean).join(' · ');
}

/** The stops as a list, for the review, the trip and the receipt. */
export function stopsHtml(points) {
  return points.map((pt, i) => {
    const kind = pointKind(i, points.length);
    const extra = contactLine(pt);
    return `<li class="stop stop--${kind}">
      <span class="route__dot route__dot--${kind}" aria-hidden="true"></span>
      <span class="stop__text"><small>${pointName(i, points.length)}</small><strong>${escapeHtml(pt.place.label)}</strong>${extra ? `<span>${escapeHtml(extra)}</span>` : ''}</span>
    </li>`;
  }).join('');
}

/** The fare as bill lines. */
export function billHtml(vehicleId, km, helper, tip = 0) {
  const v = VEHICLES[vehicleId];
  const f = fare(vehicleId, km, helper);
  const extraKm = Math.max(0, km - INCLUDED_KM);
  const rows = [
    [`Base fare, first ${INCLUDED_KM} km`, rupees(f.base)],
    extraKm > 0 ? [`${km1(extraKm)} km × ${rupees(v.perKm)}`, rupees(f.distance)] : null,
    helper ? ['Loading helper', rupees(f.help)] : null,
    tip ? ['Tip for the driver', rupees(tip)] : null,
  ].filter(Boolean);
  return `${rows.map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('')}<div class="bill__total"><dt>Total</dt><dd>${rupees(f.total + tip)}</dd></div>`;
}

// ---------- Book screen ----------

function renderPoints() {
  const n = book.points.length;
  const rows = book.points.map((pt, i) => {
    const kind = pointKind(i, n);
    const extra = pt ? contactLine(pt) : '';
    return `<div class="route__item">
      <button class="route__field" type="button" data-point="${i}">
        <span class="route__dot route__dot--${kind}" aria-hidden="true">${kind === 'stop' ? i : ''}</span>
        <span class="route__text"><small>${pointName(i, n)}</small>
          <span class="${pt ? '' : 'is-empty'}">${pt ? escapeHtml(pt.place.label) : kind === 'pickup' ? 'Where from?' : kind === 'drop' ? 'Where to?' : 'Add the stop'}</span>
          ${pt ? `<em class="${extra ? '' : 'is-missing'}">${extra ? escapeHtml(extra) : 'Add floor and contact'}</em>` : ''}
        </span>
      </button>
      ${kind === 'stop' ? `<button class="iconbtn route__remove" type="button" data-remove-point="${i}" aria-label="Remove stop ${i}">×</button>` : ''}
    </div>`;
  });
  const add = n < MAX_POINTS && allSet() ? '<button class="route__add" type="button" data-add-point>+ Add a stop</button>' : '';
  $('[data-points]').innerHTML = rows.join('') + add;
}

function renderVehicles() {
  $('[data-vehicles]').innerHTML = ORDER.map((id) => {
    const v = VEHICLES[id];
    const price = book.km ? rupees(fare(id, book.km, book.helper && v.helper > 0).total) : `from ${rupees(v.base)}`;
    const eta = book.km ? ` · ${minutesText(etaMinutes(book.km, v.avgKmh))}` : '';
    return `<label class="vehicle">
      <input type="radio" name="vehicle" value="${id}" ${id === book.vehicle ? 'checked' : ''} />
      ${vehiclePicture(id, 'side', 'vehicle__pic')}
      <span class="vehicle__name">${escapeHtml(v.name)}<small>${escapeHtml(v.payload)} · ${escapeHtml(v.space)}${eta}</small></span>
      <span class="vehicle__fare">${price}</span>
    </label>`;
  }).join('');
}

export function renderBook() {
  renderPoints();
  const v = VEHICLES[book.vehicle];
  const meta = $('[data-route-meta]');
  const stops = book.points.length - 2;
  if (book.routing) meta.textContent = 'Finding the road route…';
  else if (book.km) meta.textContent = `${km1(book.km)} km by road${stops ? ` with ${stops} stop${stops > 1 ? 's' : ''}` : ''} · about ${minutesText(etaMinutes(book.km, v.avgKmh))} in a ${v.name.toLowerCase()}`;
  else if (allSet() && book.failed) meta.textContent = 'No road route through these places. Try a place nearby.';
  else meta.textContent = 'Add a pickup and a drop to see the fare';

  renderVehicles();
  $('[data-goods]').innerHTML = GOODS.map((g) => `<label class="chip chip--radio"><input type="radio" name="goods" value="${g}" ${g === book.goods ? 'checked' : ''} /><span>${g}</span></label>`).join('');
  $('[data-helper-row]').hidden = v.helper === 0;
  $('[data-helper]').checked = book.helper;
  $('[data-helper-price]').textContent = v.helper ? `${rupees(v.helper)} · loads and unloads with the driver` : '';

  const total = book.km ? fare(book.vehicle, book.km, helperOn()).total : null;
  $('[data-total]').textContent = total === null ? '–' : rupees(total);
  const cont = $('[data-continue]');
  cont.textContent = `Continue with ${v.name.toLowerCase()}`;
  cont.disabled = !book.km || book.routing;
  // Search: on to the vehicle once both places are set and the road route is known.
  $('[data-to-pick]').disabled = !book.km || book.routing;
  const set = book.points.filter(Boolean);
  $('[data-pick-route]').textContent = book.km && set.length >= 2
    ? `${shortPlace(set[0].place)} to ${shortPlace(set.at(-1).place)} · ${km1(book.km)} km by road`
    : '';
}

let routeAbort = null;
export async function updateRoute() {
  routeAbort?.abort();
  book.km = null;
  book.line = null;
  book.failed = false;
  const map = await mapFor('book');
  const set = book.points.filter(Boolean);
  const n = book.points.length;
  map.show({ points: book.points.map((pt, i) => pt && { ...pt.place, kind: pointKind(i, n), title: pt.place.label }).filter(Boolean) });
  if (!allSet() || set.length < 2) {
    book.routing = false;
    // With only a pickup, the vehicles near it drive around it, as while waiting to book.
    roamNear(map, book.points[0]?.place ?? null);
    return renderBook();
  }
  roamNear(map, null);
  routeAbort = new AbortController();
  book.routing = true;
  renderBook();
  try {
    const route = await roadRouteThrough(set.map((pt) => pt.place), routeAbort.signal);
    book.km = route.km;
    book.line = route.line;
    map.show({ points: book.points.map((pt, i) => ({ ...pt.place, kind: pointKind(i, n), title: pt.place.label })), line: route.line });
  } catch (err) {
    if (err.name === 'AbortError') return;
    book.failed = true;
  }
  book.routing = false;
  renderBook();
}

$('[data-points]').addEventListener('click', (e) => {
  const remove = e.target.closest('[data-remove-point]');
  if (remove) {
    book.points.splice(Number(remove.dataset.removePoint), 1);
    return updateRoute();
  }
  if (e.target.closest('[data-add-point]')) {
    book.points.splice(book.points.length - 1, 0, null);
    renderPoints();
    return go(`#/search/p${book.points.length - 2}`);
  }
  const row = e.target.closest('[data-point]');
  if (!row) return;
  const i = Number(row.dataset.point);
  go(book.points[i] ? `#/details/${i}` : `#/search/p${i}`);
});
$('[data-vehicles]').addEventListener('change', (e) => {
  book.vehicle = e.target.value;
  renderBook();
});
$('[data-goods]').addEventListener('change', (e) => (book.goods = e.target.value));
$('[data-helper]').addEventListener('change', (e) => {
  book.helper = e.target.checked;
  renderBook();
});
$('[data-to-pick]').addEventListener('click', () => go('#/pick'));
$('[data-continue]').addEventListener('click', () => {
  if (!book.when.now) {
    const problem = whenProblem(book.when);
    if (problem) return toast(problem);
  }
  go('#/review');
});

// Pickup time: now, or a day in the next week and a two-hour window.
export function renderDays() {
  const select = $('[data-day]');
  const today = new Date();
  const names = ['Today', 'Tomorrow'];
  select.innerHTML = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const label = names[i] ?? d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    return `<option value="${dayValue(d)}">${label}</option>`;
  }).join('');
  if (SLOTS.every((s) => s <= today.getHours())) select.selectedIndex = 1;
}

function renderSlots() {
  const day = $('[data-day]').value;
  const now = new Date();
  const open = SLOTS.filter((slot) => !whenProblem({ day, slot }, now));
  if (!open.includes(book.when.slot)) book.when = { day, slot: open[0] };
  book.when.day = day;
  $('[data-slots]').innerHTML = SLOTS.map((slot) => {
    const off = !open.includes(slot);
    return `<label class="slot"><input type="radio" name="slot" value="${slot}" ${slot === book.when.slot ? 'checked' : ''} ${off ? 'disabled' : ''} /><span>${slotText(slot)}</span></label>`;
  }).join('');
}
$('[data-when]').addEventListener('change', (e) => {
  const later = e.target.value === 'later';
  $('[data-later]').hidden = !later;
  book.when = later ? { day: $('[data-day]').value, slot: undefined } : { now: true };
  if (later) renderSlots();
});
$('[data-day]').addEventListener('change', renderSlots);
$('[data-slots]').addEventListener('change', (e) => (book.when = { day: $('[data-day]').value, slot: Number(e.target.value) }));

// ---------- Place search, for any part of the app that needs a place ----------

/** target prefix → { screen it sits on, placeholder, pick(place, arg, address), offerSaved } */
const TARGETS = {};
export const addSearchTarget = (prefix, t) => (TARGETS[prefix] = t);
const targetOf = (arg) => {
  const prefix = Object.keys(TARGETS).find((p) => arg.startsWith(p));
  return prefix ? { t: TARGETS[prefix], rest: arg.slice(prefix.length) } : null;
};

let searchArg = '';
let searchAbort = null;
let searchTimer = 0;

function placeRow(p, tag = '', addressId = '') {
  return `<li><button class="result" type="button" data-lat="${p.lat}" data-lon="${p.lon}" data-label="${escapeHtml(p.label)}" data-name="${escapeHtml(p.name ?? '')}" data-detail="${escapeHtml(p.detail ?? '')}" data-address="${addressId}">
    <span class="result__name">${tag ? `<span class="result__tag">${escapeHtml(tag)}</span>` : ''}${escapeHtml(p.name ?? p.label)}</span>
    ${p.detail || p.label ? `<span class="result__detail">${escapeHtml(p.detail || p.label)}</span>` : ''}
  </button></li>`;
}

function showRecent() {
  const recent = store.recent();
  $('[data-search-note]').textContent = recent.length ? 'Recent' : '';
  $('[data-results]').innerHTML = recent.map((p) => placeRow(p)).join('');
}

OVERLAYS.search = {
  on: (arg) => targetOf(arg)?.t.screen ?? 'book',
  open(arg) {
    const found = targetOf(arg);
    if (!found) return go('#/home', true);
    searchArg = arg;
    const input = $('[data-search-input]');
    input.placeholder = typeof found.t.placeholder === 'function' ? found.t.placeholder(found.rest) : found.t.placeholder;
    input.value = '';
    const saved = found.t.offerSaved ? store.addresses() : [];
    $('[data-search-saved]').innerHTML = saved.length
      ? `<p class="search__note">Saved</p><ul>${saved.map((a) => placeRow({ ...a.place, name: a.label === 'Other' ? a.title || shortPlace(a.place) : a.label, detail: a.place.label }, '', a.id)).join('')}</ul>`
      : '';
    layOutPair(found);
    $('[data-search]').classList.remove('is-typing');
    $('[data-search-note]').textContent = '';
    // Looking for the drop with no pickup yet: the pickup is where the phone is, found quietly in the background.
    const pi = pairIndex(found);
    if (pi !== null && pi !== 0 && !book.points[0]) fillPickupHere();
    drawSearchMap();
    $('[data-mappick]').hidden = true;
    $('[data-search]').hidden = false;
    showRecent();
    setTimeout(() => input.focus(), 50);
  },
  close() {
    searchAbort?.abort();
    $('[data-mappick]').hidden = true;
    $('[data-search]').hidden = true;
  },
};

/**
 * Searching for the pickup or the drop shows both, stacked with the route dots: the one being searched holds the
 * input, the other shows its place (or asks for it) and switches the search to it when tapped.
 */
function pairIndex(found) {
  if (!found || found.t !== TARGETS.p) return null;
  const i = Number(found.rest);
  const last = book.points.length - 1;
  return i === 0 || i === last ? i : null;
}
function layOutPair(found) {
  const input = $('[data-search-input]');
  const locate = $('[data-locate]');
  const i = pairIndex(found);
  const pair = i !== null;
  $('[data-search-pair]').hidden = !pair;
  $('[data-search-single]').hidden = pair;
  if (!pair) {
    if (input.parentElement !== $('[data-search-single]')) $('[data-search-single]').append(input);
    $('[data-search-single]').append(locate);
    return;
  }
  const last = book.points.length - 1;
  const active = i === 0 ? 'pickup' : 'drop';
  const other = i === 0 ? last : 0;
  const otherKind = active === 'pickup' ? 'drop' : 'pickup';
  const otherPt = book.points[other];
  const here = book.points[i];
  input.placeholder = here ? shortPlace(here.place) : active === 'pickup' ? 'Where from?' : 'Where to?';
  const slot = $(`[data-pair-slot="${active}"]`);
  // Moving the field would take the focus (and the keyboard) away mid-word: only when it is not there already.
  if (input.parentElement !== slot) slot.replaceChildren(input);
  const empty = otherKind === 'pickup' ? (locatingPickup ? 'Finding where you are…' : 'Add the pickup') : 'Add the drop';
  $(`[data-pair-slot="${otherKind}"]`).innerHTML = `<button class="pair__other${otherPt ? '' : ' is-empty'}" type="button" data-pair-go="${other}">${
    otherPt ? escapeHtml(shortPlace(otherPt.place)) : empty}</button>`;
  // Where the phone is goes with the pickup, whichever of the two is being searched.
  $('[data-pair-slot="pickup"]').append(locate);
}

/** The map above the fields: the pickup and drop set so far, joined by the road once both are. */
async function drawSearchMap() {
  const map = await mapFor('search');
  map.resize();
  const found = targetOf(searchArg);
  const n = book.points.length;
  const pts = pairIndex(found) !== null
    ? book.points.map((pt, i) => pt && { ...pt.place, kind: pointKind(i, n), title: pt.place.label }).filter(Boolean)
    : [];
  if (pts.length) map.show({ points: pts, line: allSet() ? book.line : null });
  else map.view([CITY_AT.lat, CITY_AT.lon], 12);
}

/** Where the phone is, as a place. Rejects with the browser's error when it will not say. */
function placeHere() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('no geolocation'));
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const lat = Number(coords.latitude.toFixed(6));
        const lon = Number(coords.longitude.toFixed(6));
        let place = null;
        try {
          place = await reversePlace(lat, lon);
        } catch {}
        resolve(place ? { ...place, lat, lon } : { lat, lon, name: 'Current location', label: `Current location (${lat.toFixed(4)}, ${lon.toFixed(4)})` });
      },
      reject,
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  });
}

let locatingPickup = false;
const setPickup = (place) => {
  book.points[0] = { place, house: '', landmark: '', contact: book.points[0]?.contact ?? me() };
  updateRoute();
};
function refreshSearch() {
  if ($('[data-search]').hidden) return;
  layOutPair(targetOf(searchArg));
  drawSearchMap();
}
async function fillPickupHere() {
  locatingPickup = true;
  try {
    const place = await placeHere();
    if (!book.points[0]) setPickup(place);
  } catch {}
  locatingPickup = false;
  refreshSearch();
}
$('[data-search-pair]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pair-go]');
  if (b) go(`#/search/p${b.dataset.pairGo}`, true);
});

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
  const address = d.address ? store.addresses().find((a) => a.id === d.address) : null;
  const place = address ? address.place : { lat: Number(d.lat), lon: Number(d.lon), label: d.label, name: d.name || undefined, detail: d.detail };
  pickPlace(place, address);
});

function pickPlace(place, address = null) {
  const found = targetOf(searchArg);
  if (!found) return;
  store.remember(place);
  found.t.pick(place, found.rest, address);
}

// The crosshair in the field: where the phone is. Beside the pickup it sets the pickup, even while the drop is
// being searched; on its own (a saved address, a move) it takes the place being searched for.
$('[data-locate]').addEventListener('click', async () => {
  const note = $('[data-search-note]');
  const btn = $('[data-locate]');
  if (!navigator.geolocation) return (note.textContent = 'This phone does not share its location with the browser.');
  note.textContent = 'Finding where you are…';
  btn.classList.add('is-busy');
  let place;
  try {
    place = await placeHere();
  } catch (err) {
    btn.classList.remove('is-busy');
    note.textContent = err?.code === 1
      ? 'Location is turned off for Bhejo. Allow it in the browser settings, or search instead.'
      : 'Could not find your location. Search for the place instead.';
    return;
  }
  btn.classList.remove('is-busy');
  note.textContent = '';
  const pi = pairIndex(targetOf(searchArg));
  if (pi !== null && pi !== 0) {
    setPickup(place);
    return refreshSearch();
  }
  pickPlace(place);
});
$('[data-search-input]').addEventListener('input', (e) => $('[data-search]').classList.toggle('is-typing', !!e.target.value.trim()));
// ---------- Choose on the map ----------
// A full map with a pin in the middle: drag the map under it, the address it points at is looked up when it
// settles, and Confirm picks it like a search result.
let pickMap = null;
let pickPending = null;
let pickTimer = 0;
let pickTurn = 0;
const CITY_AT = { lat: 12.9716, lon: 77.5946 };

function kindOfSearch() {
  const found = targetOf(searchArg);
  if (found?.t === TARGETS.p) {
    const kind = pointKind(Number(found.rest), book.points.length);
    return kind === 'pickup' ? 'Pickup' : kind === 'drop' ? 'Drop' : 'Stop';
  }
  return 'Place';
}

async function lookUpPin() {
  const turn = ++pickTurn;
  const c = pickMap.center();
  const lat = Number(c.lat.toFixed(6));
  const lon = Number(c.lon.toFixed(6));
  const text = $('[data-mappick-place]');
  const ok = $('[data-mappick-confirm]');
  text.textContent = 'Finding the address…';
  ok.disabled = true;
  let place = null;
  try {
    place = await reversePlace(lat, lon);
  } catch {}
  if (turn !== pickTurn) return;
  // With no street or building there the lookup names the spot "Current location": a pin is named by its area.
  if (place?.name === 'Current location') {
    const name = place.detail ? `Near ${place.detail.split(',')[0]}` : 'Pin on the map';
    place = { ...place, name, label: place.detail ? `${name}, ${place.detail}` : name };
  }
  pickPending = place ? { ...place, lat, lon } : { lat, lon, name: 'Pin on the map', label: `Pin on the map (${lat.toFixed(4)}, ${lon.toFixed(4)})` };
  text.textContent = pickPending.label;
  ok.disabled = false;
}

$('[data-pick-map]').addEventListener('click', async () => {
  const found = targetOf(searchArg);
  if (!found) return;
  const kind = kindOfSearch();
  $('[data-mappick-kind]').textContent = kind;
  $('[data-mappick-confirm]').textContent = kind === 'Place' ? 'Confirm this place' : `Confirm the ${kind.toLowerCase()}`;
  $('[data-mappick-tip]').textContent = kind === 'Place' ? 'The place is here' : `Your ${kind.toLowerCase()} will be here`;
  $('[data-mappick-pin]').classList.toggle('needlepin--pickup', kind === 'Pickup');
  const box = $('[data-mappick]');
  box.hidden = false;
  pickMap = await mapFor('pick', { draggable: true });
  pickMap.resize();
  // Start where this point already is, else at the pickup, else the city.
  const i = found.t === TARGETS.p ? Number(found.rest) : -1;
  const at = book.points[i]?.place ?? book.points[0]?.place ?? CITY_AT;
  pickMap.view([at.lat, at.lon], 16);
  if (!box.dataset.wired) {
    box.dataset.wired = '1';
    pickMap.on('movestart', () => box.classList.add('is-moving'));
    pickMap.on('moveend', () => {
      box.classList.remove('is-moving');
      clearTimeout(pickTimer);
      pickTimer = setTimeout(lookUpPin, 400);
    });
  }
  lookUpPin();
});
$('[data-mappick-back]').addEventListener('click', () => ($('[data-mappick]').hidden = true));
$('[data-mappick-confirm]').addEventListener('click', () => {
  if (!pickPending) return;
  $('[data-mappick]').hidden = true;
  pickPlace(pickPending);
});

$('[data-search-close]').addEventListener('click', () => back(`#/${targetOf(searchArg)?.t.screen ?? 'book'}`));

// Booking points: p0 is the pickup, the last is the drop.
addSearchTarget('p', {
  screen: 'book',
  offerSaved: true,
  placeholder: (rest) => {
    const i = Number(rest);
    const kind = pointKind(i, book.points.length);
    return kind === 'pickup' ? 'Search the pickup place' : kind === 'drop' ? 'Search the drop place' : `Search stop ${i}`;
  },
  pick(place, rest, address) {
    const i = Number(rest);
    if (!(i >= 0 && i < book.points.length)) return back('#/book');
    const old = book.points[i];
    if (address) {
      book.points[i] = { place, house: address.house ?? '', landmark: address.landmark ?? '', contact: { name: address.contactName ?? '', phone: address.contactPhone ?? '' } };
    } else {
      book.points[i] = { place, house: old?.house ?? '', landmark: old?.landmark ?? '', contact: old?.contact ?? (i === 0 ? me() : { name: '', phone: '' }) };
    }
    updateRoute();
    const last = book.points.length - 1;
    if (i === 0 || i === last) {
      // Pickup and drop are set in one go: on to the other while it is empty, then back to the booking, where
      // the floor and contact for each can be added.
      const other = i === 0 ? last : 0;
      if (!book.points[other]) return go(`#/search/p${other}`, true);
      return back('#/book');
    }
    // A stop: straight on to its details, in place of the search, so Back returns to the booking.
    if (address) back('#/book');
    else go(`#/details/${i}`, true);
  },
});

/** Opens the booking with this place as the drop, from the home screen. */
export function startWithDrop(place, address = null) {
  const last = book.points.length - 1;
  book.points[last] = address
    ? { place, house: address.house ?? '', landmark: address.landmark ?? '', contact: { name: address.contactName ?? '', phone: address.contactPhone ?? '' } }
    : { place, house: '', landmark: '', contact: { name: '', phone: '' } };
  go('#/book');
  updateRoute();
}

// ---------- Details of one point ----------

const detailsForm = $('[data-details-form]');
const df = (n) => detailsForm.elements[n];
let detailsIndex = 0;

OVERLAYS.details = {
  on: () => 'book',
  open(arg) {
    const i = Number(arg);
    const pt = book.points[i];
    if (!pt) return go('#/book', true);
    detailsIndex = i;
    const n = book.points.length;
    $('[data-details-title]').textContent = `${pointName(i, n)} details`;
    $('[data-details-place]').textContent = pt.place.label;
    df('house').value = pt.house ?? '';
    df('landmark').value = pt.landmark ?? '';
    const mine = me();
    const isMe = !!pt.contact?.phone && pt.contact.phone === mine.phone;
    df('me').checked = isMe;
    df('contactName').value = pt.contact?.name ?? '';
    df('contactPhone').value = pt.contact?.phone ? showPhone(pt.contact.phone) : '';
    $('[data-details-error]').textContent = '';
    $('[data-details]').hidden = false;
  },
  close: () => ($('[data-details]').hidden = true),
};

df('me').addEventListener('change', () => {
  const mine = me();
  if (df('me').checked) {
    df('contactName').value = mine.name;
    df('contactPhone').value = mine.phone ? showPhone(mine.phone) : '';
  } else {
    df('contactName').value = '';
    df('contactPhone').value = '';
  }
});
$('[data-details-change]').addEventListener('click', () => go(`#/search/p${detailsIndex}`, true));
for (const el of $$('[data-details-close]')) el.addEventListener('click', () => back('#/book'));

detailsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = df('contactPhone').value.trim();
  const phone = raw ? normalizePhone(raw) : '';
  if (phone === null) {
    $('[data-details-error]').textContent = 'Enter a 10-digit mobile number, like 98765 43210.';
    return df('contactPhone').focus();
  }
  const pt = book.points[detailsIndex];
  if (pt) {
    Object.assign(pt, {
      house: df('house').value.trim(),
      landmark: df('landmark').value.trim(),
      contact: { name: df('contactName').value.trim(), phone },
    });
  }
  back('#/book');
  renderBook();
});

// ---------- Review and place the booking ----------

export function renderReview() {
  if (!book.km || !allSet()) return go('#/book', true);
  const v = VEHICLES[book.vehicle];
  const helper = helperOn();
  $('[data-review-points]').innerHTML = stopsHtml(book.points);
  $('[data-review-facts]').innerHTML = factsHtml([
    ['Vehicle', `${v.name}, up to ${v.payload}`],
    ['Sending', book.goods],
    ['Pickup time', whenText(book.when)],
    ['Distance', `${km1(book.km)} km by road`],
    ['Loading helper', helper ? 'Yes' : ''],
  ]);
  $('[data-review-bill]').innerHTML = billHtml(book.vehicle, book.km, helper);
  $(`[data-pay] [value="${book.pay}"]`).checked = true;
  renderPayLine();
  $('[data-place-order]').textContent = `Book ${v.name.toLowerCase()}`;
}

function renderPayLine() {
  $('[data-review-pay]').textContent = book.pay === 'upi' ? 'UPI at the drop' : 'Cash at the drop';
  $('[data-review-total]').textContent = rupees(fare(book.vehicle, book.km, helperOn()).total);
}
$('[data-pay]').addEventListener('change', (e) => {
  book.pay = e.target.value;
  renderPayLine();
});

$('[data-place-order]').addEventListener('click', () => {
  if (!book.km || !allSet()) return;
  if (!book.when.now && whenProblem(book.when)) return toast(whenProblem(book.when));
  const ref = bookingRef();
  const now = Date.now();
  const helper = helperOn();
  const pickup = book.points[0].place;
  const scheduled = !book.when.now;
  const start = demoStart(pickup, ref);
  const trip = {
    ref,
    createdAt: now,
    points: structuredClone(book.points),
    km: book.km,
    line: book.line,
    vehicle: book.vehicle,
    helper,
    goods: book.goods,
    when: book.when,
    whenText: whenText(book.when),
    payment: book.pay,
    fare: fare(book.vehicle, book.km, helper),
    notes: $('[data-review-notes]').value.trim(),
    name: store.profile().name,
    phone: store.session()?.phone ?? '',
    status: scheduled ? 'scheduled' : 'active',
    startAt: scheduled ? null : now,
    driver: demoDriver(ref),
    approach: [[start.lat, start.lon], [pickup.lat, pickup.lon]],
  };
  store.addTrip(trip);
  store.notify({
    id: `${ref}:booked`,
    ref,
    title: scheduled ? 'Trip scheduled' : 'Booking placed',
    body: `${VEHICLES[trip.vehicle].name} for ${trip.whenText.toLowerCase()}, ${shortPlace(pickup)} to ${shortPlace(trip.points.at(-1).place)}. Reference ${ref}.`,
  });
  // The driver's way to the pickup by road, when the route service answers; a straight line until then.
  roadRoute(start, pickup)
    .then((r) => store.updateTrip(ref, { approach: thinLine(r.line, 120) }))
    .catch(() => {});

  // A fresh booking keeps the pickup, the usual way people book.
  book.points = [book.points[0], null];
  book.km = null;
  book.line = null;
  $('[data-review-notes]').value = '';
  go(`#/trip/${encodeURIComponent(ref)}`, true);
  updateRoute();
});

SCREENS.book = {
  chrome: 'back',
  title: 'Book a trip',
  up: '#/home',
  render(arg) {
    // A stop added and then left empty is dropped when the booking itself shows again (not under the search).
    if (arg !== null) {
      const before = book.points.length;
      book.points = book.points.filter((pt, i, all) => pt || i === 0 || i === all.length - 1);
      if (book.points.length !== before) updateRoute();
    }
    renderBook();
    mapFor('book');
  },
};
// Vehicle: what goes, in what, and when. Only once the places are set (Search, above).
SCREENS.pick = {
  chrome: 'back',
  title: 'Choose a vehicle',
  up: '#/book',
  render(arg) {
    if (arg === null) return;
    if (!book.km) return go('#/book', true);
    renderBook();
  },
};
SCREENS.review = { chrome: 'back', title: 'Checkout', up: '#/pick', render: (arg) => arg !== null && renderReview() };
