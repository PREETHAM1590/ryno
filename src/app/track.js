// After booking: the trip screen (tracking a live trip, a scheduled one, a delivered or cancelled one), the clock
// that moves trips along and sends notifications, cancelling, rating and tipping, the receipt, the trip list and
// the notifications list.
import { VEHICLES } from '../data.js';
import { showPhone } from '../booking.js';
import { PHASES, phaseAt, phaseStarts, along, lineKm, minutesLeft, splitAt, seeded } from './dispatch.js';
import { book, updateRoute, stopsHtml, billHtml } from './book.js';
import { pictures, vehiclePicture } from './renders.js';
import {
  $, $$, store, rupees, km1, escapeHtml, shortPlace, toast, share, factsHtml, mapFor, go, back, twoTap,
  timeText, dateText, dayText, sendToBhejo, channel, SCREENS, OVERLAYS, currentScreen, BRAND, roamNear, turn,
} from './ui.js';

const DELIVERED = PHASES.length - 1;
const payText = (p) => (p === 'upi' ? 'UPI' : 'Cash');
const payWord = (p) => (p === 'upi' ? 'UPI' : 'cash');
const tipOf = (t) => t.rating?.tip ?? 0;
const pickupOf = (t) => t.points[0].place;
const dropOf = (t) => t.points.at(-1).place;
const firstName = (t) => t.driver?.name.split(' ')[0] ?? 'the driver';
const totalOf = (t) => t.fare.total + tipOf(t);
/** The code the receiver gives the driver at the drop: the same for a trip every time (demo, from its reference). */
const dropCode = (t) => String(1000 + Math.floor(seeded(`${t.ref}:drop`)() * 9000));

// The trip's seven steps, each its own screen: Match, Arrive, Load, Track, Handover, Pay, Delivered.
const STAGE = { finding: 'Match', enroute: 'Arrive', arrived: 'Arrive', loading: 'Load', transit: 'Track', reached: 'Handover', pay: 'Pay' };

/** Which of the ten steps a trip is on, or null when it is not under way (scheduled, cancelled). */
function stageOf(s) {
  if (s.kind === 'completed') return 'Delivered';
  return s.kind === 'active' ? STAGE[s.ph.id] : null;
}

/** What a trip is doing now: active (with its phase), scheduled, completed or cancelled. */
export function liveState(t, now = Date.now()) {
  if (t.status === 'cancelled') return { kind: 'cancelled' };
  if (t.status === 'completed') return { kind: 'completed' };
  if (t.status === 'scheduled' || !Number.isFinite(t.startAt)) return { kind: 'scheduled' };
  const ph = phaseAt(t.startAt, now);
  return ph.index >= DELIVERED ? { kind: 'completed', ph } : { kind: 'active', ph };
}

const approachMin = (t) => Math.max(3, Math.round((lineKm(t.approach) / VEHICLES[t.vehicle].avgKmh) * 60));
const tripMin = (t) => Math.max(5, Math.round((t.km / VEHICLES[t.vehicle].avgKmh) * 60));

function etaText(t, ph) {
  switch (ph.id) {
    case 'finding': return 'Matching you with a driver nearby';
    case 'enroute': return `Reaches the pickup in about ${minutesLeft(approachMin(t), ph.progress)} min`;
    case 'arrived': return `Share code ${t.driver.otp} with ${firstName(t)} to start loading`;
    case 'loading': return `${firstName(t)} is loading the goods`;
    case 'transit': return `Reaches the drop in about ${minutesLeft(tripMin(t), ph.progress)} min`;
    case 'reached': return `The receiver checks the goods and shares code ${dropCode(t)} with ${firstName(t)}`;
    case 'pay': return t.paid ? `Paid ${rupees(totalOf(t))} by ${payWord(t.payment)}` : `${rupees(totalOf(t))} to ${firstName(t)} by ${payWord(t.payment)}`;
    default: return '';
  }
}

/** Where the driver is on the map at a phase. */
function driverAt(t, ph) {
  const p = (pl) => [pl.lat, pl.lon];
  switch (ph.id) {
    case 'enroute': return along(t.approach, ph.progress);
    case 'arrived':
    case 'loading': return p(pickupOf(t));
    case 'transit': return t.line?.length ? along(t.line, ph.progress) : p(pickupOf(t));
    case 'reached':
    case 'pay':
    case 'delivered': return p(dropOf(t));
    default: return null;
  }
}

/** The way the vehicle faces, in degrees clockwise from north, while it drives; null while it stands. */
function headingAt(t, ph) {
  const line = ph.id === 'enroute' ? t.approach : ph.id === 'transit' ? t.line : null;
  if (!line || line.length < 2) return null;
  const a = along(line, Math.max(0, ph.progress - 0.01));
  const b = along(line, Math.min(1, ph.progress + 0.01));
  const east = (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180);
  const north = b[0] - a[0];
  return east || north ? (Math.atan2(east, north) * 180) / Math.PI : null;
}
let lastHeading = 0;
let roamingFor = null;
// Marker size by vehicle, so a bike reads smaller than a truck on the map.
const MARKER = { bike: 56, trike: 64, mini: 74, truck: 92 };

// ---------- Notifications ----------

const NOTICES = {
  enroute: (t) => [`${t.driver.name} is on the way`, `${VEHICLES[t.vehicle].name} ${t.driver.plate}. Your pickup code is ${t.driver.otp}.`],
  arrived: (t) => ['Driver at the pickup', `${firstName(t)} has arrived. Share code ${t.driver.otp} to start loading.`],
  transit: (t) => ['Goods on the way', `Loaded and heading to ${shortPlace(dropOf(t))}.`],
  reached: (t) => ['At the drop', `${firstName(t)} is handing over. The receiver shares code ${dropCode(t)} once the goods are checked.`],
  pay: (t) => ['Time to pay', `${rupees(totalOf(t))} to ${firstName(t)} by ${payWord(t.payment)}.`],
  delivered: (t) => ['Delivered', `Trip ${t.ref} is complete. Rate ${firstName(t)} and keep the receipt.`],
};

export const notifyOn = () => {
  try {
    return localStorage.getItem('bhejo-app-notify') === '1';
  } catch {
    return false;
  }
};

function pushNotice(id, title, body, ref) {
  if (!store.notify({ id, title, body, ref })) return;
  if (!notifyOn() || typeof Notification === 'undefined' || Notification.permission !== 'granted' || !document.hidden) return;
  const options = { body, icon: '/app/icon-192.png', badge: '/app/icon-192.png', tag: ref };
  navigator.serviceWorker?.getRegistration('/app/')
    .then((reg) => (reg ? reg.showNotification(title, options) : new Notification(title, options)))
    .catch(() => {});
}

/** Moves every live trip along: notices for the phase it is in, and completion once delivered. */
export function tick(now = Date.now()) {
  for (const t of store.trips()) {
    if (t.status !== 'active') continue;
    const s = liveState(t, now);
    const id = s.kind === 'completed' ? 'delivered' : s.ph?.id;
    if (NOTICES[id]) pushNotice(`${t.ref}:${id}`, ...NOTICES[id](t), t.ref);
    // Delivered: the trip closes, and the fare counts as paid (cash is confirmed by the driver).
    if (s.kind === 'completed') store.updateTrip(t.ref, { status: 'completed', paid: true, completedAt: phaseStarts(t.startAt)[DELIVERED] });
  }
  renderDots();
}

export function renderDots() {
  $('[data-bell-dot]').hidden = store.unread() === 0;
  $('[data-trips-dot]').hidden = !store.trips().some((t) => t.status === 'active');
}

// ---------- The trip screen ----------

let current = null; // the trip's reference
let shownPhase = null;
let shownStage = null; // the step on screen, so a new one turns in

const setRemove = twoTap($('[data-trip-remove]'), 'Remove from your trips', 'Tap again to remove', () => {
  store.removeTrip(current);
  toast('Trip removed');
  go('#/trips', true);
});

async function renderTrip(arg) {
  // A different trip opens on the flat map, framed on where it is.
  if (arg && arg !== current) mapFor('trip', { draggable: true }).then((m) => m.isTilted() && setTilt(false));
  if (arg) current = arg;
  const t = store.trip(current);
  if (!t) return go('#/trips', true);
  const v = VEHICLES[t.vehicle];
  $('[data-trip-points]').innerHTML = stopsHtml(t.points);
  $('[data-trip-facts]').innerHTML = factsHtml([
    ['Reference', t.ref],
    ['Vehicle', `${v.name}${t.helper ? ', with a loading helper' : ''}`],
    ['Sending', t.goods],
    ['Pickup time', t.whenText],
    ['Distance', `${km1(t.km)} km by road`],
    ['Fare', `${rupees(t.fare.total + tipOf(t))}, ${payWord(t.payment)} to the driver`],
    ['Notes', t.notes],
    ['Booked', dateText(t.createdAt)],
  ]);
  shownPhase = null;
  shownStage = null;
  roamingFor = undefined;
  await updateTrip(t);
  // Framed again once the map has its size on screen (it had none while the screen was hidden).
  requestAnimationFrame(() => requestAnimationFrame(() => {
    shownPhase = null;
    updateTrip();
  }));
}

/** The parts of the trip screen that change as it moves along. Runs every second while the screen is open. */
async function updateTrip(t = store.trip(current)) {
  if (!t) return;
  const s = liveState(t);
  // Each step of the trip is its own screen: a new one turns in like a page (not when the trip is opened).
  const stage = stageOf(s);
  if (shownStage && stage && stage !== shownStage && currentScreen() === 'trip') {
    turn('forward', () => {
      paintTrip(t, s);
      $('[data-scroller]').scrollTop = 0;
    });
  } else paintTrip(t, s);
  shownStage = stage;
  await updateMap(t, s);
}

/**
 * What only this step shows, under the title: who is being matched, what is being loaded, how far is left,
 * the code for the handover, the fare to pay, the tick when it is done. The driver card, the pickup code
 * and the rate and receipt buttons below it show on the steps they belong to.
 */
let stageHtml = '';
function paintStage(t, s, stage) {
  const el = $('[data-stage]');
  const ph = s.ph;
  const v = VEHICLES[t.vehicle];
  const name = firstName(t);
  let html = '';
  switch (stage) {
    case 'Match':
      html = `<div class="stage__match">
          <span class="stage__radar" aria-hidden="true">${vehiclePicture(t.vehicle, 'side', 'stage__pic')}</span>
          <p>Looking for a ${escapeHtml(v.name.toLowerCase())} near <strong>${escapeHtml(shortPlace(pickupOf(t)))}</strong></p>
        </div>`;
      break;
    case 'Load': {
      const steps = ['Goods counted at the pickup', 'Loaded into the vehicle', 'Tied down and ready to go'];
      const done = Math.floor(ph.progress * steps.length);
      html = `<ol class="stage__checks">${steps.map((x, i) => `<li class="${i < done ? 'is-done' : i === done ? 'is-now' : ''}">${x}</li>`).join('')}</ol>
        <p class="stage__note">${t.helper ? `${name} and a loading helper are loading.` : `${name} loads. A loading helper was not booked.`}</p>`;
      break;
    }
    case 'Track': {
      const min = minutesLeft(tripMin(t), ph.progress);
      const left = Math.max(0, t.km * (1 - ph.progress));
      html = `<div class="stage__eta"><strong>${min}<small> min</small></strong><span>to ${escapeHtml(shortPlace(dropOf(t)))}<br />${km1(left)} km to go</span></div>`;
      break;
    }
    case 'Handover':
      html = `<div class="otpcard otpcard--drop"><p>Ask the receiver to check the goods, then give ${escapeHtml(name)} this code</p><strong class="otpcard__code">${dropCode(t)}</strong></div>`;
      break;
    case 'Pay': {
      const amount = rupees(totalOf(t));
      if (t.paid) {
        html = `<div class="stage__pay is-paid"><strong>${amount}</strong><span>Paid by ${payWord(t.payment)}</span></div>`;
      } else if (t.payment === 'upi') {
        html = `<div class="stage__pay"><strong>${amount}</strong><span>Scan ${escapeHtml(name)}'s UPI QR code</span></div>
          <button class="btn btn--block wiggle" type="button" data-trip-pay>I have paid ${amount}</button>
          <p class="stage__note">Demo: no money moves here. In a real trip you pay ${escapeHtml(name)} in your UPI app.</p>`;
      } else {
        html = `<div class="stage__pay"><strong>${amount}</strong><span>Hand it to ${escapeHtml(name)} in cash</span></div>
          <p class="stage__note">${escapeHtml(name)} confirms the cash, then the trip closes.</p>`;
      }
      break;
    }
    case 'Delivered':
      html = `<div class="stage__done"><span class="stage__tick" aria-hidden="true"></span><p>Delivered to <strong>${escapeHtml(shortPlace(dropOf(t)))}</strong></p></div>`;
      break;
    default:
      html = '';
  }
  // Only rewritten when it changes, so a button in it keeps its focus through the once-a-second update.
  if (stageHtml !== html) {
    stageHtml = html;
    el.innerHTML = html;
  }
  el.hidden = !html;
}

$('[data-stage]').addEventListener('click', (e) => {
  if (!e.target.closest('[data-trip-pay]')) return;
  store.updateTrip(current, { paid: true });
  toast('Marked as paid. Demo trip: no money moved.');
  updateTrip();
});

/** Everything on the trip screen but the map, for the step the trip is on. */
function paintTrip(t, s) {
  const live = s.kind === 'active';
  const ph = s.ph;
  const idx = live ? ph.index : s.kind === 'completed' ? DELIVERED : -1;
  const stage = stageOf(s);

  $('[data-screen="trip"]').dataset.step = stage ?? s.kind;
  paintStage(t, s, stage);

  $('[data-demo-note]').hidden = !(live || s.kind === 'scheduled');
  const title = $('[data-trip-title]');
  const eta = $('[data-trip-eta]');
  if (live) {
    title.textContent = ph.phase.title;
    eta.textContent = etaText(t, ph);
  } else if (s.kind === 'scheduled') {
    title.textContent = 'Trip scheduled';
    eta.textContent = t.whenText;
  } else if (s.kind === 'completed') {
    title.textContent = 'Delivered';
    eta.textContent = `${t.completedAt ? `At ${timeText(t.completedAt)} · ` : ''}${rupees(t.fare.total + tipOf(t))} by ${payWord(t.payment)}`;
  } else {
    title.textContent = 'Trip cancelled';
    eta.textContent = t.cancel?.reason ?? '';
  }

  const segs = PHASES.slice(0, DELIVERED);
  $('[data-progress]').hidden = !(live || s.kind === 'completed');
  $('[data-progress]').innerHTML = segs.map((_, i) => {
    const fill = i < idx ? 1 : i === idx && live ? ph.progress : 0;
    return `<span style="--done:${fill.toFixed(3)}"></span>`;
  }).join('');

  $('[data-otp]').hidden = !(live && (ph.id === 'enroute' || ph.id === 'arrived'));
  $('[data-otp-code]').textContent = t.driver.otp;

  const showDriver = (live && idx >= 1) || s.kind === 'completed';
  $('[data-driver]').hidden = !showDriver;
  $('[data-driver-initials]').textContent = t.driver.initials;
  const picKey = `${t.vehicle}:${!!pictures()}`;
  const picEl = $('[data-driver-pic]');
  if (picEl.dataset.key !== picKey) {
    picEl.dataset.key = picKey;
    picEl.innerHTML = vehiclePicture(t.vehicle, 'side', 'driver__pic');
  }
  $('[data-driver-name]').textContent = t.driver.name;
  // The plate alone: the picture beside it shows the vehicle, and the meta line names it.
  $('[data-driver-plate]').textContent = t.driver.plate;
  $('[data-driver-meta]').textContent = `${VEHICLES[t.vehicle].name} · ★ ${t.driver.rating} · demo driver`;
  $('[data-driver-call]').hidden = !live;

  $('[data-live-actions]').hidden = !(live || s.kind === 'scheduled');
  $('[data-trip-cancel-open]').hidden = !(s.kind === 'scheduled' || (live && idx <= 2));
  $('[data-scheduled]').hidden = s.kind !== 'scheduled';
  $('[data-scheduled-text]').textContent = `Pickup ${t.whenText.toLowerCase()}. The driver's name, vehicle and pickup code show here before the pickup.`;

  $('[data-done]').hidden = s.kind !== 'completed';
  $('[data-trip-rate]').hidden = !!t.rating;
  $('[data-trip-rate]').href = `#/rate/${encodeURIComponent(t.ref)}`;
  $('[data-trip-receipt]').href = `#/receipt/${encodeURIComponent(t.ref)}`;
  const rated = $('[data-trip-rated]');
  rated.hidden = !t.rating;
  if (t.rating) rated.textContent = `You rated ${t.rating.stars} star${t.rating.stars > 1 ? 's' : ''}${t.rating.tip ? ` and tipped ${rupees(t.rating.tip)}` : ''}.`;

  $('[data-trip-send]').hidden = !(live || s.kind === 'scheduled');
  $('[data-trip-send]').textContent = `Also send this booking to Bhejo by ${channel}`;
  $('[data-trip-remove]').hidden = live || s.kind === 'scheduled';
  setRemove('Remove from your trips');

  $('[data-timeline]').innerHTML = timelineHtml(t, s);
}

/** The map: the route, the driver's way to the pickup while they come, and the driver. */
async function updateMap(t, s) {
  const live = s.kind === 'active';
  const ph = s.ph;
  const idx = live ? ph.index : s.kind === 'completed' ? DELIVERED : -1;
  const map = await mapFor('trip', { draggable: true });
  if (current !== t.ref) return;
  const coming = live && idx <= 1;
  const phaseKey = `${t.ref}:${s.kind}:${coming ? 'approach' : 'trip'}`;
  if (shownPhase !== phaseKey) {
    const n = t.points.length;
    const pickup = pickupOf(t);
    map.show({
      points: t.points.map((pt, i) => ({ ...pt.place, kind: i === 0 ? 'pickup' : i === n - 1 ? 'drop' : 'stop', title: pt.place.label })),
      line: t.line,
      fit: false,
    });
    // Each stage frames what matters in it: the driver's way to the pickup, then the trip itself.
    if (coming) map.fitTo([...(t.approach ?? []), [pickup.lat, pickup.lon]]);
    else map.fitTo(t.line?.length ? t.line : t.points.map((pt) => [pt.place.lat, pt.place.lon]));
    shownPhase = phaseKey;
  }
  // The route as it is now: the road left to the pickup while the driver comes (it follows the road once
  // the route service has answered), and the part of the trip already driven, greyed.
  map.progress({
    toPickup: live && ph.id === 'enroute' ? splitAt(t.approach, ph.progress)[1] : null,
    driven: live && ph.id === 'transit' && t.line?.length ? splitAt(t.line, ph.progress)[0]
      : live && idx > 4 ? t.line : s.kind === 'completed' ? t.line : null,
  });
  // While a driver is being found, the vehicles near the pickup drive around it on the map.
  const roamKey = live && ph.id === 'finding' ? t.ref : null;
  if (roamKey !== roamingFor) {
    roamingFor = roamKey;
    roamNear(map, roamKey ? pickupOf(t) : null);
  }
  const at = placeDriver(map, t, s);
  if (at && live && idx >= 1) map.follow(at);
  map.setPulse(live && ph.id === 'finding' ? [pickupOf(t).lat, pickupOf(t).lon] : null);

  // The 3D drive view is offered while there is a vehicle on the road to follow.
  const tiltBtn = $('[data-trip-tilt]');
  tiltBtn.hidden = !at;
  if (!at && map.isTilted()) setTilt(false);
}

/** Puts the driver's vehicle where it is now, facing the way it drives. Returns where, or null. */
function placeDriver(map, t, s = liveState(t)) {
  const live = s.kind === 'active';
  const at = live ? driverAt(t, s.ph) : null;
  const heading = live ? headingAt(t, s.ph) : null;
  if (heading !== null) lastHeading = heading;
  const pics = pictures()?.[t.vehicle];
  // Empty on the way to the pickup, loaded once loading is half done, empty again once handed over.
  const id = live ? s.ph.id : null;
  const loaded = id === 'transit' || (id === 'loading' && s.ph.progress > 0.5) || (id === 'reached' && s.ph.progress < 0.5);
  const sprite = (loaded ? pics?.sprite : pics?.spriteEmpty ?? pics?.sprite) ?? null;
  const busy = id === 'loading' ? 'loading' : id === 'reached' ? 'unloading' : null;
  map.setDriver(at, { sprite, picture: pics?.top ?? null, heading: lastHeading, size: MARKER[t.vehicle] ?? 56, busy });
  return at;
}

// Between the once-a-second updates, the vehicle glides: placed about 20 times a second while the trip is open.
let glideLast = 0;
function glide(now) {
  requestAnimationFrame(glide);
  if (now - glideLast < 50 || document.hidden || currentScreen() !== 'trip') return;
  glideLast = now;
  const t = current && store.trip(current);
  const s = t && liveState(t);
  if (s?.kind !== 'active' || s.ph.id === 'finding') return;
  mapFor('trip', { draggable: true }).then((map) => current === t.ref && placeDriver(map, t));
}
requestAnimationFrame(glide);

async function setTilt(on) {
  const map = await mapFor('trip', { draggable: true });
  const t = current && store.trip(current);
  const s = t && liveState(t);
  const at = s?.kind === 'active' ? driverAt(t, s.ph) : null;
  map.setTilt(on && !!at, at);
  const btn = $('[data-trip-tilt]');
  btn.setAttribute('aria-pressed', String(map.isTilted()));
  btn.textContent = map.isTilted() ? '2D' : '3D';
  if (!map.isTilted()) {
    shownPhase = null; // back to framing the stage
    updateTrip();
  }
}
$('[data-trip-tilt]').addEventListener('click', async () => setTilt(!(await mapFor('trip', { draggable: true })).isTilted()));

function timelineHtml(t, s) {
  const rows = [[t.createdAt, 'Booked', `Reference ${t.ref}`]];
  if (Number.isFinite(t.startAt)) {
    const starts = phaseStarts(t.startAt);
    const reached = s.kind === 'active' ? s.ph.index : s.kind === 'completed' ? DELIVERED : -1;
    const cancelAt = t.cancel?.at ?? Infinity;
    PHASES.forEach((p, i) => {
      if (i === 0 || i > reached || starts[i] > cancelAt) return;
      rows.push([starts[i], p.short, '']);
    });
  }
  if (t.cancel) rows.push([t.cancel.at, 'Cancelled', t.cancel.reason]);
  return rows.map(([at, what, note]) => `<li><time>${timeText(at)}</time><span><strong>${escapeHtml(what)}</strong>${note ? `<small>${escapeHtml(note)}</small>` : ''}</span></li>`).join('');
}

$('[data-trip-fit]').addEventListener('click', async () => {
  if ((await mapFor('trip', { draggable: true })).isTilted()) return setTilt(false);
  shownPhase = null; // frames the stage the trip is in again
  updateTrip();
});
$('[data-driver-call]').addEventListener('click', () => toast('This is a demo driver. Calls connect once the app is linked to Bhejo dispatch.'));
$('[data-trip-share]').addEventListener('click', () => {
  const t = store.trip(current);
  if (!t) return;
  share({
    title: `Bhejo trip ${t.ref}`,
    text: `My Bhejo trip ${t.ref}: ${VEHICLES[t.vehicle].name} ${t.driver.plate}, ${shortPlace(pickupOf(t))} to ${shortPlace(dropOf(t))}, ${t.whenText.toLowerCase()}.`,
  });
});
$('[data-run-demo]').addEventListener('click', () => {
  store.updateTrip(current, { status: 'active', startAt: Date.now() });
  shownPhase = null;
  updateTrip();
});
$('[data-trip-cancel-open]').addEventListener('click', () => go(`#/cancel/${encodeURIComponent(current)}`));
$('[data-trip-again]').addEventListener('click', () => {
  const t = store.trip(current);
  if (!t) return;
  Object.assign(book, { points: structuredClone(t.points), vehicle: t.vehicle, helper: t.helper, goods: t.goods ?? book.goods });
  go('#/book');
  updateRoute();
});
$('[data-trip-send]').addEventListener('click', () => {
  const t = store.trip(current);
  if (t) sendToBhejo(`Booking ${t.ref}`, bookingText(t));
});

/** The trip written out, one fact a line, for Bhejo or for support. */
export function bookingText(t) {
  const n = t.points.length;
  const stops = t.points.map((pt, i) => {
    const name = i === 0 ? 'Pickup' : i === n - 1 ? 'Drop' : `Stop ${i}`;
    const extra = [pt.house, pt.landmark, pt.contact?.phone ? `${pt.contact.name || 'Contact'} ${showPhone(pt.contact.phone)}` : ''].filter(Boolean).join(', ');
    return `${name}: ${pt.place.label}${extra ? ` (${extra})` : ''}`;
  });
  return [
    `Booking ${t.ref}`,
    '',
    ...stops,
    `When: ${t.whenText}`,
    `Vehicle: ${VEHICLES[t.vehicle].name}${t.helper ? ', with a loading helper' : ''}`,
    `Sending: ${t.goods}`,
    `Distance: ${km1(t.km)} km`,
    `Estimated fare: ${rupees(t.fare.total)}, ${payWord(t.payment)}`,
    t.notes ? `Notes: ${t.notes}` : null,
    '',
    t.name ? `Name: ${t.name}` : null,
    t.phone ? `Phone: ${showPhone(t.phone)}` : null,
  ].filter((l) => l !== null).join('\n');
}

SCREENS.trip = { chrome: 'back', title: 'Trip', up: '#/trips', render: renderTrip };

// ---------- Cancel ----------

const cancelForm = $('[data-cancel-form]');
OVERLAYS.cancel = {
  on: () => 'trip',
  open(arg) {
    current = arg || current;
    const t = store.trip(current);
    const s = t && liveState(t);
    if (!t || !(s.kind === 'scheduled' || (s.kind === 'active' && s.ph.index <= 2))) return go(`#/trip/${encodeURIComponent(current)}`, true);
    cancelForm.reset();
    $('[data-cancel-go]').disabled = true;
    $('[data-cancel]').hidden = false;
  },
  close: () => ($('[data-cancel]').hidden = true),
};
cancelForm.addEventListener('change', () => ($('[data-cancel-go]').disabled = !cancelForm.elements.reason.value));
for (const el of $$('[data-cancel-close]')) el.addEventListener('click', () => back(`#/trip/${encodeURIComponent(current)}`));
cancelForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const reason = cancelForm.elements.reason.value;
  const t = store.trip(current);
  const s = t && liveState(t);
  if (!reason || !s || !(s.kind === 'scheduled' || (s.kind === 'active' && s.ph.index <= 2))) return;
  const at = Date.now();
  store.updateTrip(current, { status: 'cancelled', cancel: { reason, at } });
  store.notify({ id: `${current}:cancelled`, ref: current, title: 'Trip cancelled', body: `${current}: ${reason}.` });
  toast('Trip cancelled');
  back(`#/trip/${encodeURIComponent(current)}`);
});

// ---------- Rate and tip ----------

const rateForm = $('[data-rate-form]');
const GOOD = ['On time', 'Careful with the goods', 'Polite', 'Helped with loading', 'Clean vehicle'];
const BAD = ['Late', 'Rough with the goods', 'Rude', 'Took a long route', 'Asked for extra money'];
let stars = 0;
let rateRef = null;

function renderStars() {
  for (const b of $$('[data-star]')) {
    const n = Number(b.dataset.star);
    b.classList.toggle('is-on', n <= stars);
    b.setAttribute('aria-checked', String(n === stars));
  }
  const tags = stars >= 4 ? GOOD : stars ? BAD : [];
  $('[data-rate-tags]').innerHTML = tags.map((g) => `<label class="chip chip--check"><input type="checkbox" name="tag" value="${g}" /><span>${g}</span></label>`).join('');
  $('[data-rate-submit]').disabled = !stars;
}

function renderRate(arg) {
  if (arg === null) return;
  rateRef = arg;
  const t = store.trip(arg);
  if (!t || t.status !== 'completed') return go(t ? `#/trip/${encodeURIComponent(arg)}` : '#/trips', true);
  rateForm.reset();
  stars = t.rating?.stars ?? 0;
  $('[data-rate-initials]').textContent = t.driver.initials;
  $('[data-rate-title]').textContent = `How was the trip with ${firstName(t)}?`;
  $('[data-rate-sub]').textContent = `${VEHICLES[t.vehicle].name} · ${t.driver.plate} · demo driver`;
  renderStars();
}
$('[data-stars]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-star]');
  if (!b) return;
  stars = Number(b.dataset.star);
  renderStars();
});
rateForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!stars) return;
  const tags = $$('[name="tag"]:checked', rateForm).map((c) => c.value);
  const tip = Number(rateForm.elements.tip.value) || 0;
  store.updateTrip(rateRef, { rating: { stars, tags, tip, comment: rateForm.elements.comment.value.trim(), at: Date.now() } });
  toast(tip ? `Thanks. Add ${rupees(tip)} for the driver when you pay.` : 'Thanks for rating the trip');
  go(`#/receipt/${encodeURIComponent(rateRef)}`, true);
});
SCREENS.rate = { chrome: 'back', title: 'Rate the trip', up: '#/trips', render: renderRate };

// ---------- Receipt ----------

let receiptRef = null;
function renderReceipt(arg) {
  if (arg === null) return;
  receiptRef = arg;
  const t = store.trip(arg);
  if (!t || t.status !== 'completed') return go(t ? `#/trip/${encodeURIComponent(arg)}` : '#/trips', true);
  const p = store.profile();
  const b = store.business();
  const v = VEHICLES[t.vehicle];
  $('[data-inv-ref]').textContent = `${t.ref} · ${dayText(t.completedAt ?? t.createdAt)}`;
  $('[data-inv-facts]').innerHTML = factsHtml([
    ['Billed to', [b.company || t.name || p.name, t.phone ? showPhone(t.phone) : '', p.email].filter(Boolean).join(', ')],
    ['GSTIN', b.gstin],
    ['Billing address', b.company ? b.address : ''],
    ['Vehicle', `${v.name}, ${t.driver.plate}`],
    ['Driver', `${t.driver.name} (demo)`],
    ['Sending', t.goods],
    ['Distance', `${km1(t.km)} km by road`],
    ['Delivered', t.completedAt ? dateText(t.completedAt) : ''],
  ]);
  $('[data-inv-points]').innerHTML = stopsHtml(t.points);
  $('[data-inv-bill]').innerHTML = billHtml(t.vehicle, t.km, t.helper, tipOf(t));
  $('[data-inv-foot]').textContent = `Paid to the driver by ${payWord(t.payment)}. Fare from ${BRAND.name}'s rate card for ${km1(t.km)} km by road. The driver on this trip is a demo, as tracking is not yet connected to dispatch.`;
}
$('[data-inv-print]').addEventListener('click', () => window.print());
$('[data-inv-share]').addEventListener('click', () => {
  const t = store.trip(receiptRef);
  if (!t) return;
  share({ title: `Bhejo receipt ${t.ref}`, text: `Bhejo trip ${t.ref}, ${shortPlace(pickupOf(t))} to ${shortPlace(dropOf(t))}: ${rupees(t.fare.total + tipOf(t))} paid by ${payWord(t.payment)}.` });
});
SCREENS.receipt = { chrome: 'back', title: 'Receipt', up: '#/trips', render: renderReceipt };

// ---------- Trip list ----------

export function statusText(t) {
  const s = liveState(t);
  if (s.kind === 'active') return { text: s.ph.phase.short, live: true };
  if (s.kind === 'scheduled') return { text: 'Scheduled', live: true };
  if (s.kind === 'completed') return { text: 'Delivered', live: false };
  return { text: 'Cancelled', live: false };
}

/** A trip in the list: the vehicle and when, its state, the route as dots on a line, and the fare. */
export function tripCard(t) {
  const v = VEHICLES[t.vehicle];
  const st = statusText(t);
  const stops = t.points.length - 2;
  const tone = st.live ? 'live' : t.status === 'cancelled' ? 'off' : 'done';
  const when = t.createdAt ?? t.startAt;
  return `<a class="tcard tcard--${tone}" href="#/trip/${encodeURIComponent(t.ref)}">
    <span class="tcard__head">
      <span class="tcard__art">${vehiclePicture(t.vehicle, 'side', 'tcard__pic')}</span>
      <span class="tcard__who"><strong>${escapeHtml(v.name)}</strong><small>${when ? `${escapeHtml(dateText(when))} · ` : ''}${escapeHtml(t.ref)}</small></span>
    </span>
    <span class="tcard__path">
      <span class="tcard__stop"><span class="route__dot route__dot--pickup" aria-hidden="true"></span><span>${escapeHtml(shortPlace(pickupOf(t)))}</span></span>
      ${stops ? `<span class="tcard__more">${stops} stop${stops > 1 ? 's' : ''} on the way</span>` : ''}
      <span class="tcard__stop"><span class="route__dot route__dot--drop" aria-hidden="true"></span><span>${escapeHtml(shortPlace(dropOf(t)))}</span></span>
    </span>
    <span class="tcard__foot"><span class="tcard__state">${escapeHtml(st.text)}</span>${t.km ? `<span class="tcard__km">${km1(t.km)} km</span>` : ''}<strong>${rupees(totalOf(t))}</strong></span>
  </a>`;
}

function renderTrips() {
  const filter = $('[data-trip-filter] input:checked').value;
  const all = store.trips();
  const kinds = { ongoing: ['active', 'scheduled'], completed: ['completed'], cancelled: ['cancelled'] };
  const trips = filter === 'all' ? all : all.filter((t) => kinds[filter].includes(t.status));
  $('[data-trips-empty]').hidden = trips.length > 0;
  $('[data-empty-title]').textContent = all.length ? { ongoing: 'Nothing on the move', completed: 'No finished trips yet', cancelled: 'No cancelled trips' }[filter] ?? 'No trips' : 'No trips yet';
  $('[data-empty-text]').textContent = all.length ? 'Trips show here as they move along.' : 'Trips you book are kept here, with the route, the driver and the receipt.';
  // The summary across every trip: how many, how many delivered, and what the delivered ones cost.
  const done = all.filter((t) => t.status === 'completed');
  $('[data-trip-sum]').hidden = !all.length;
  $('[data-sum-trips]').textContent = String(all.length);
  $('[data-sum-done]').textContent = String(done.length);
  $('[data-sum-spent]').textContent = rupees(done.reduce((sum, t) => sum + totalOf(t), 0));
  // Moving trips first, under their own heading, then the rest.
  const live = trips.filter((t) => t.status === 'active' || t.status === 'scheduled');
  const rest = trips.filter((t) => !live.includes(t));
  const group = (label, list) => (list.length ? `<li class="trips__label">${label}</li>${list.map((t) => `<li>${tripCard(t)}</li>`).join('')}` : '');
  $('[data-trips]').innerHTML = live.length && rest.length ? group('Ongoing', live) + group('Earlier', rest) : trips.map((t) => `<li>${tripCard(t)}</li>`).join('');
}
$('[data-trip-filter]').addEventListener('change', renderTrips);
SCREENS.trips = { chrome: 'tabs', tab: 'trips', title: 'Trips', render: renderTrips };

// ---------- Live trips on the home screen ----------

export function renderLive() {
  const live = store.trips().filter((t) => t.status === 'active' || t.status === 'scheduled');
  $('[data-live]').hidden = !live.length;
  const html = live.map((t) => {
    const s = liveState(t);
    const title = s.kind === 'active' ? s.ph.phase.short : 'Scheduled';
    const sub = s.kind === 'active' ? etaText(t, s.ph) : t.whenText;
    const segs = PHASES.slice(0, DELIVERED);
    const bar = s.kind === 'active'
      ? `<span class="livecard__bar">${segs.map((_, i) => `<span style="--done:${(i < s.ph.index ? 1 : i === s.ph.index ? s.ph.progress : 0).toFixed(2)}"></span>`).join('')}</span>`
      : '';
    return `<a class="livecard" href="#/trip/${encodeURIComponent(t.ref)}">
      <span class="livecard__art">${vehiclePicture(t.vehicle, 'side', 'livecard__pic')}<span class="livecard__pulse" aria-hidden="true"></span></span>
      <span class="livecard__text"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(sub)}</small><small>${escapeHtml(shortPlace(pickupOf(t)))} to ${escapeHtml(shortPlace(dropOf(t)))}</small>${bar}</span>
      <span class="livecard__go">Track</span>
    </a>`;
  }).join('');
  // Redrawn every second: only touch the page when something shown has changed, so the pictures never flicker.
  if (html !== liveHtml) {
    liveHtml = html;
    $('[data-live-list]').innerHTML = html;
  }
}
let liveHtml = null;

// ---------- Notifications list ----------

const ago = (ms) => {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  return dateText(ms);
};

function renderInbox() {
  const items = store.inbox();
  $('[data-inbox-empty]').hidden = items.length > 0;
  $('[data-inbox-tools]').hidden = !items.length;
  $('[data-inbox]').innerHTML = items.map((n) => {
    const inner = `<span class="note__dot ${n.read ? '' : 'is-new'}" aria-hidden="true"></span><span class="note__text"><strong>${escapeHtml(n.title)}</strong><span>${escapeHtml(n.body ?? '')}</span><small>${ago(n.at)}</small></span>`;
    return `<li>${n.ref ? `<a class="note" href="#/trip/${encodeURIComponent(n.ref)}">${inner}</a>` : `<div class="note">${inner}</div>`}</li>`;
  }).join('');
  store.markAllRead();
  renderDots();
}
$('[data-inbox-clear]').addEventListener('click', () => {
  store.clearInbox();
  renderInbox();
});
SCREENS.inbox = { chrome: 'back', title: 'Notifications', up: '#/home', render: renderInbox };

// ---------- The clock ----------

setInterval(() => {
  tick();
  const screen = currentScreen();
  if (screen === 'trip') updateTrip();
  else if (screen === 'home') renderLive();
}, 1000);
