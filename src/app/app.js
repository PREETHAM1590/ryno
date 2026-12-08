// The Bhejo app. This file is the shell: splash, onboarding, sign-in, the home screen and the account screens.
// Booking lives in book.js, tracking, receipts and the trip list in track.js, shared pieces and the router in ui.js.
// Installable as a web app (see /app/manifest.webmanifest and /app/sw.js); screens are picked by the address hash,
// so the phone's back button and gesture move between them like a native app.
import '@fontsource-variable/archivo/wdth.css';
import pinSvgRaw from '@phosphor-icons/core/assets/regular/map-pin.svg?raw';
const PIN_SVG = pinSvgRaw.replace('<svg ', '<svg class="icon" aria-hidden="true" focusable="false" ');
import { VEHICLES, ORDER, INCLUDED_KM, fare } from '../data.js';
import { normalizePhone, showPhone } from '../booking.js';
import { mountFigures } from '../figures.js';
import { isGstin, LABELS } from './store.js';
import { createCode, checkCode, resendIn, codeMessage, initials, MAX_TRIES } from './auth.js';
import {
  $, $$, store, BRAND, rupees, escapeHtml, shortPlace, toast, share, copyText, twoTap, reducedMotion, go, back,
  route, onRoute, setGate, SCREENS, sendToBhejo, channel, bhejoEmail, dayText, mapFor, roamNear, afterTurn, currentScreen,
} from './ui.js';
import { reversePlace } from '../trip.js';
import { book, renderDays, updateRoute, startWithDrop, addSearchTarget } from './book.js';
import { tick, renderLive, renderDots, bookingText, notifyOn } from './track.js';
import { loadPictures, vehiclePicture } from './renders.js';
import { mountTurntables } from './turntable.js';
import { createShowroom } from './viewer.js';
import { smoothScroll } from '../smooth.js';
import './glide.js';

function renderMe() {
  const p = store.profile();
  const phone = store.session()?.phone ?? p.phone;
  for (const el of $$('[data-initials]')) el.textContent = initials(p.name, phone);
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

let pending = null; // the code waiting to be typed
const loginForm = $('[data-login]');
const loginPhone = loginForm.elements.phone;

loginPhone.addEventListener('input', () => {
  $('[data-login-error]').textContent = '';
  $('[data-login-go]').disabled = !normalizePhone(loginPhone.value);
});
loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const phone = normalizePhone(loginPhone.value);
  if (!phone) {
    $('[data-login-error]').textContent = 'Enter a 10-digit mobile number, like 98765 43210.';
    return loginPhone.focus();
  }
  pending = createCode(phone);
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
  const wait = resendIn(pending);
  const b = $('[data-resend]');
  b.disabled = wait > 0;
  b.textContent = wait > 0 ? `Send a new code in 0:${String(wait).padStart(2, '0')}` : 'Send a new code';
}
function renderVerify(arg) {
  if (arg === null) return;
  if (!pending) return go('#/login', true);
  $('[data-verify-phone]').textContent = showPhone(pending.phone);
  $('[data-demo-code]').textContent = pending.code;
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
  const { result, pending: next } = checkCode(pending, otpInput.value);
  if (result !== 'ok') {
    pending = next ?? pending;
    $('[data-verify-error]').textContent = codeMessage(result, MAX_TRIES - (pending?.tries ?? 0));
    otpInput.value = '';
    renderOtp();
    return otpInput.focus();
  }
  const phone = pending.phone;
  pending = null;
  store.signIn(phone);
  store.saveProfile({ ...store.profile(), phone });
  renderMe();
  go(store.profile().name ? '#/home' : '#/name', true);
});
$('[data-demo-fill]').addEventListener('click', () => {
  otpInput.value = pending?.code ?? '';
  otpInput.dispatchEvent(new Event('input'));
});
$('[data-resend]').addEventListener('click', () => {
  if (!pending || resendIn(pending) > 0) return;
  pending = createCode(pending.phone);
  renderVerify('');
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

// Opening a search from home goes through the booking screen first, so Back from the search lands on the booking.
let thenSearch = null;
onRoute((screen) => {
  if (screen === 'book' && thenSearch) {
    const next = thenSearch;
    thenSearch = null;
    go(next);
  }
});
function bookThenSearch(i) {
  thenSearch = `#/search/p${i}`;
  go('#/book');
}

const addressName = (a) => (a.label === 'Other' ? a.title || shortPlace(a.place) : a.label);

function renderHome() {
  const pickup = book.points[0];
  const pt = $('[data-home-pickup-text]');
  pt.textContent = pickup ? pickup.place.label : 'Set the pickup location';
  pt.classList.toggle('is-empty', !pickup);

  const addresses = store.addresses().slice(0, 4);
  $('[data-saved-chips]').innerHTML = addresses.map((a) => `<button class="chip" type="button" data-go-address="${a.id}"><strong>${escapeHtml(addressName(a))}</strong> ${escapeHtml(shortPlace(a.place))}</button>`).join('')
    + '<a class="chip chip--add" href="#/address/new">+ Save an address</a>';

  $('[data-tiles]').innerHTML = ORDER.map((id) => {
    const v = VEHICLES[id];
    return `<button class="fleetcard" type="button" data-go-vehicle="${id}" aria-label="${escapeHtml(v.name)}, view in 3D">
      <span class="fleetcard__pic turnbox">${vehiclePicture(id, 'side', 'turnbox__still')}<canvas class="turnbox__live" data-turn="${id}" aria-hidden="true"></canvas></span>
      <span class="fleetcard__name">${escapeHtml(v.name)}</span>
      <span class="fleetcard__meta">Up to ${escapeHtml(v.payload)}</span>
      <span class="fleetcard__fare">from ${rupees(v.base)}</span>
    </button>`;
  }).join('');
  mountTurntables($('[data-tiles]'), { reducedMotion, after: loadPictures() });
  $('[data-service-art]').innerHTML = vehiclePicture('truck', 'side', 'service__pic');

  renderLive();
  homeMap();

  // Book again: the last finished trips, one per drop.
  const seen = new Set();
  const again = store.trips()
    .filter((t) => t.status === 'completed' || t.status === 'cancelled')
    .filter((t) => !seen.has(t.points.at(-1).place.label) && seen.add(t.points.at(-1).place.label))
    .slice(0, 3);
  $('[data-recent]').hidden = !again.length;
  $('[data-recent-list]').innerHTML = again.map((t) => `<button class="again" type="button" data-again="${escapeHtml(t.ref)}">
    <i class="again__icon" aria-hidden="true">↻</i>
    <span class="again__text"><strong>To ${escapeHtml(shortPlace(t.points.at(-1).place))}</strong><small>From ${escapeHtml(shortPlace(t.points[0].place))} · ${escapeHtml(VEHICLES[t.vehicle].name)}</small></span>
  </button>`).join('');
}

// The map behind the home screen, centred on the pickup once there is one, on the city until then.
const CITY = { lat: 12.9716, lon: 77.5946 };
async function homeMap() {
  const map = await mapFor('home', { draggable: true });
  wireHomeMap(map);
  const at = book.points[0]?.place ?? CITY;
  map.view([at.lat, at.lon], 15);
  const n = await roamNear(map, at);
  const note = $('[data-nearby]');
  note.hidden = !n;
  note.textContent = `${n} vehicles nearby · demo`;
}
// The home map moves like a phone map: drag and pinch it, or the + and - buttons. While it moves the pin lifts
// and the pickup card slides down out of the way; let go and they come back, and a drag puts the pickup where
// the pin points.
let homeWired = false;
let lookupTimer = 0;
let lookupTurn = 0;
function wireHomeMap(map) {
  if (homeWired) return;
  homeWired = true;
  const home = $('[data-screen="home"]');
  const el = $('[data-map="home"]');
  let settle = 0;
  const moving = () => {
    clearTimeout(settle);
    home.classList.add('is-panning');
  };
  const still = (after = 260) => {
    clearTimeout(settle);
    settle = setTimeout(() => home.classList.remove('is-panning'), after);
  };
  el.addEventListener('pointerdown', moving);
  addEventListener('pointerup', () => home.classList.contains('is-panning') && still());
  addEventListener('pointercancel', () => still());
  el.addEventListener('wheel', () => {
    moving();
    still(500);
  }, { passive: true });
  for (const b of document.querySelectorAll('[data-home-zoom]')) {
    b.addEventListener('click', () => (b.dataset.homeZoom === 'in' ? map.zoomIn() : map.zoomOut()));
  }
  map.on('dragend', () => {
    clearTimeout(lookupTimer);
    lookupTimer = setTimeout(() => pickupAtPin(map), 450);
  });
}

async function pickupAtPin(map) {
  const c = map.center();
  const lat = Number(c.lat.toFixed(6));
  const lon = Number(c.lon.toFixed(6));
  const turn = ++lookupTurn;
  const text = $('[data-home-pickup-text]');
  text.textContent = 'Finding the address…';
  text.classList.remove('is-empty');
  let place = null;
  try {
    place = await reversePlace(lat, lon);
  } catch {}
  if (turn !== lookupTurn) return;
  place = place ? { ...place, lat, lon } : { lat, lon, name: 'Pin on the map', label: `Pin on the map (${lat.toFixed(4)}, ${lon.toFixed(4)})` };
  const old = book.points[0];
  book.points[0] = { place, house: '', landmark: '', contact: old?.contact ?? { name: store.profile().name, phone: store.session()?.phone ?? '' } };
  text.textContent = place.label;
  updateRoute();
}

$('[data-home-locate]').addEventListener('click', () => {
  if (!navigator.geolocation) return toast('This phone does not share its location with the browser');
  toast('Finding where you are…');
  navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      const lat = Number(coords.latitude.toFixed(6));
      const lon = Number(coords.longitude.toFixed(6));
      let place = null;
      try {
        place = await reversePlace(lat, lon);
      } catch {}
      place = place ? { ...place, lat, lon } : { lat, lon, name: 'Current location', label: `Current location (${lat.toFixed(4)}, ${lon.toFixed(4)})` };
      book.points[0] = { place, house: '', landmark: '', contact: { name: store.profile().name, phone: store.session()?.phone ?? '' } };
      store.remember(place);
      renderHome();
      updateRoute();
    },
    (err) => toast(err.code === err.PERMISSION_DENIED ? 'Location is turned off for Bhejo. Search for the pickup instead.' : 'Could not find your location. Search for the pickup instead.'),
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
});
$('[data-home-pickup]').addEventListener('click', () => bookThenSearch(0));
$('[data-home-drop]').addEventListener('click', () => bookThenSearch(book.points.length - 1));
$('[data-home-drop-dock]').addEventListener('click', () => bookThenSearch(book.points.length - 1));

// Scrolled past the pickup card, Home's top bar slides away and the drop search docks in its place.
{
  const dock = $('[data-home-dock]');
  const home = $('[data-screen="home"]');
  const dockFind = $('[data-home-drop-dock]');
  const scroller = $('[data-scroller]');
  const drop = $('[data-home-drop]');
  // Docked once the card's drop search has gone up under the top bar. Worked out from where it is on every
  // scroll and whenever Home shows, so a Home that appeared while hidden (at sign-in) never starts docked.
  const check = () => {
    const docked = !home.hidden && drop.getBoundingClientRect().bottom < scroller.getBoundingClientRect().top + 72;
    if (docked === home.classList.contains('is-docked')) return;
    home.classList.toggle('is-docked', docked);
    dock.setAttribute('aria-hidden', String(!docked));
    dockFind.tabIndex = docked ? 0 : -1;
  };
  scroller.addEventListener('scroll', check, { passive: true });
  new MutationObserver(check).observe(home, { attributes: true, attributeFilter: ['hidden'] });
  check();
}
$('[data-saved-chips]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-go-address]');
  if (!b) return;
  const a = store.addresses().find((x) => x.id === b.dataset.goAddress);
  if (a) startWithDrop(a.place, a);
});
$('[data-tiles]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-go-vehicle]');
  if (!b) return;
  // A vehicle card opens it in the 3D showroom; booking it is one tap from there.
  go(`#/vehicle/${b.dataset.goVehicle}`);
});
$('[data-recent-list]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-again]');
  const t = b && store.trip(b.dataset.again);
  if (!t) return;
  Object.assign(book, { points: structuredClone(t.points), vehicle: t.vehicle, helper: t.helper, goods: t.goods ?? book.goods });
  go('#/book');
  updateRoute();
});

// ---------- Account ----------

const readTheme = () => {
  try {
    return localStorage.getItem('bhejo-theme');
  } catch {
    return null;
  }
};

function renderAccount() {
  const p = store.profile();
  const phone = store.session()?.phone ?? p.phone;
  $('[data-me-name]').textContent = p.name || 'Add your name';
  $('[data-me-phone]').textContent = [phone ? showPhone(phone) : '', p.email].filter(Boolean).join(' · ');
  const n = store.addresses().length;
  $('[data-addr-count]').textContent = n ? `${n} saved` : 'None yet';
  const trips = store.trips();
  $('[data-me-trips]').textContent = String(trips.length);
  $('[data-me-done]').textContent = String(trips.filter((t) => t.status === 'completed').length);
  $('[data-me-places]').textContent = String(n);
  $('[data-gst-state]').textContent = store.business().gstin ? 'GSTIN added' : 'For receipts';
  const unread = store.unread();
  $('[data-inbox-count]').textContent = unread ? `${unread} new` : 'All read';
  $(`[data-theme-pick] [value="${readTheme() ?? 'light'}"]`).checked = true;
  const toggle = $('[data-notify-toggle]');
  const supported = typeof Notification !== 'undefined';
  toggle.disabled = !supported || Notification.permission === 'denied';
  toggle.checked = supported && notifyOn() && Notification.permission === 'granted';
  $('[data-notify-note]').textContent = !supported
    ? 'This browser does not show alerts from web apps'
    : Notification.permission === 'denied'
      ? 'Alerts are blocked for this site in the browser settings'
      : 'Alerts when a driver is assigned, arrives and delivers';
}

const dark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const saved = readTheme();
  // Light by default; System follows the phone.
  const isDark = saved === 'dark' || (saved === 'system' && dark.matches);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  $('meta[name="theme-color"]').content = isDark ? '#151619' : '#ffffff';
}
dark.addEventListener('change', applyTheme);
$('[data-theme-pick]').addEventListener('change', (e) => {
  try {
    localStorage.setItem('bhejo-theme', e.target.value);
  } catch {}
  applyTheme();
});

$('[data-notify-toggle]').addEventListener('change', async (e) => {
  const want = e.target.checked;
  let ok = false;
  if (want && typeof Notification !== 'undefined') ok = (await Notification.requestPermission()) === 'granted';
  try {
    localStorage.setItem('bhejo-app-notify', want && ok ? '1' : '0');
  } catch {}
  if (want && !ok) toast('Alerts were not allowed. You can turn them on in the browser settings.');
  renderAccount();
});

twoTap($('[data-clear]'), 'Clear trips', 'Tap again to clear every trip', () => {
  store.clearTrips();
  renderAccount();
  renderDots();
  toast('Trips cleared');
}, $('[data-clear-text]'));

twoTap($('[data-signout]'), 'Sign out', 'Tap again to sign out', () => {
  store.signOut();
  loginPhone.value = '';
  $('[data-login-go]').disabled = true;
  go('#/login', true);
}, $('[data-signout-text]'));

// Profile.
const profileForm = $('[data-profile]');
function renderProfile(arg) {
  if (arg === null) return;
  const p = store.profile();
  profileForm.elements.name.value = p.name;
  profileForm.elements.email.value = p.email;
  const phone = store.session()?.phone ?? p.phone;
  profileForm.elements.phone.value = phone ? showPhone(phone) : '';
  $('[data-profile-error]').textContent = '';
}
profileForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const email = profileForm.elements.email.value.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    $('[data-profile-error]').textContent = 'That email does not look right.';
    return profileForm.elements.email.focus();
  }
  store.saveProfile({ ...store.profile(), name: profileForm.elements.name.value.trim(), email });
  renderMe();
  toast('Saved');
  back('#/account');
});

// Business details.
const businessForm = $('[data-business]');
function renderBusiness(arg) {
  if (arg === null) return;
  const b = store.business();
  for (const k of ['company', 'gstin', 'address']) businessForm.elements[k].value = b[k];
  $('[data-business-error]').textContent = '';
}
businessForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = businessForm.elements;
  const gstin = f.gstin.value.trim().toUpperCase();
  if (gstin && !isGstin(gstin)) {
    $('[data-business-error]').textContent = 'A GSTIN has 15 characters, like 29ABCDE1234F1Z5.';
    return f.gstin.focus();
  }
  if (gstin && !f.company.value.trim()) {
    $('[data-business-error]').textContent = 'Add the business name that goes with the GSTIN.';
    return f.company.focus();
  }
  store.saveBusiness({ company: f.company.value.trim(), gstin, address: f.address.value.trim() });
  toast('Business details saved');
  back('#/account');
});
$('[data-business-clear]').addEventListener('click', () => {
  store.saveBusiness({});
  renderBusiness('');
  toast('Business details removed');
});

// Saved addresses.
let draft = null; // the address being edited

function renderAddresses(arg) {
  if (arg !== null) draft = null;
  const all = store.addresses();
  $('[data-addresses]').innerHTML = all.length
    ? all.map((a) => `<li><a class="row row--tall" href="#/address/${a.id}">
        <i class="addr__label" aria-hidden="true">${escapeHtml(addressName(a)[0])}</i>
        <span class="place__text"><strong>${escapeHtml(addressName(a))}</strong><small>${escapeHtml([a.house, a.place.label].filter(Boolean).join(', '))}</small></span>
      </a></li>`).join('')
    : '<li class="empty"><span class="empty__art" aria-hidden="true">' + PIN_SVG + '</span><p class="empty__title">No saved addresses</p><p>Save home, work or a shop, and book to it in one tap.</p></li>';
}

const addressForm = $('[data-address-form]');
const af = (n) => addressForm.elements[n];

function renderAddress(arg) {
  if (arg !== null && draft?.key !== arg) {
    const a = store.addresses().find((x) => x.id === arg);
    const used = new Set(store.addresses().map((x) => x.label));
    draft = a
      ? { key: arg, ...structuredClone(a) }
      : { key: arg, place: null, house: '', landmark: '', label: !used.has('Home') ? 'Home' : !used.has('Work') ? 'Work' : 'Other', title: '', contactName: '', contactPhone: '' };
    for (const k of ['house', 'landmark', 'title', 'contactName']) af(k).value = draft[k] ?? '';
    af('contactPhone').value = draft.contactPhone ? showPhone(draft.contactPhone) : '';
    $(`[data-address-label] [value="${draft.label}"]`).checked = true;
    $('[data-address-error]').textContent = '';
  }
  if (!draft) return go('#/addresses', true);
  $('[data-address-place-text]').textContent = draft.place?.label ?? 'Search for the place';
  $('[data-address-place-text]').classList.toggle('is-empty', !draft.place);
  $('[data-address-title-row]').hidden = $('[data-address-label] input:checked').value !== 'Other';
  $('[data-address-delete]').hidden = !draft.id;
}
$('[data-address-label]').addEventListener('change', () => renderAddress(null));
$('[data-address-place]').addEventListener('click', () => {
  for (const k of ['house', 'landmark', 'title', 'contactName', 'contactPhone']) draft[k] = af(k).value;
  go('#/search/addr');
});
addressForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!draft?.place) return ($('[data-address-error]').textContent = 'Search for the place first.');
  const raw = af('contactPhone').value.trim();
  const phone = raw ? normalizePhone(raw) : '';
  if (phone === null) return ($('[data-address-error]').textContent = 'Enter a 10-digit mobile number, like 98765 43210.');
  store.saveAddress({
    id: draft.id,
    place: draft.place,
    house: af('house').value.trim(),
    landmark: af('landmark').value.trim(),
    label: $('[data-address-label] input:checked').value,
    title: af('title').value.trim(),
    contactName: af('contactName').value.trim(),
    contactPhone: phone,
  });
  draft = null;
  toast('Address saved');
  back('#/addresses');
});
$('[data-address-delete]').addEventListener('click', () => {
  if (!draft?.id) return;
  store.removeAddress(draft.id);
  draft = null;
  toast('Address deleted');
  back('#/addresses');
});
addSearchTarget('addr', {
  screen: 'address',
  placeholder: 'Search the address',
  pick(place) {
    if (draft) draft.place = place;
    back('#/addresses');
  },
});

// Packers and movers.
const movers = { mfrom: null, mto: null };
const moversForm = $('[data-movers]');
function renderMovers() {
  for (const k of ['mfrom', 'mto']) {
    const el = $(`[data-mover-text="${k}"]`);
    el.textContent = movers[k]?.label ?? 'Search for the place';
    el.classList.toggle('is-empty', !movers[k]);
  }
  const day = $('[data-mover-day]');
  const tomorrow = new Date(Date.now() + 86400000);
  day.min = tomorrow.toISOString().slice(0, 10);
  $('[data-movers-note]').textContent = `Sending opens the request in your ${channel} app, written out for Bhejo. Send it from there.`;
}
for (const b of $$('[data-mover-place]')) b.addEventListener('click', () => go(`#/search/${b.dataset.moverPlace}`));
for (const k of ['mfrom', 'mto']) {
  addSearchTarget(k, {
    screen: 'movers',
    offerSaved: true,
    placeholder: k === 'mfrom' ? 'Search where you are moving from' : 'Search where you are moving to',
    pick(place) {
      movers[k] = place;
      back('#/movers');
    },
  });
}
moversForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = moversForm.elements;
  const err = $('[data-movers-error]');
  if (!movers.mfrom || !movers.mto) return (err.textContent = 'Add where you are moving from and to.');
  if (!f.day.value) return (err.textContent = 'Pick the moving day.');
  err.textContent = '';
  const phone = store.session()?.phone;
  const message = [
    'Packers and movers quote request',
    '',
    `From: ${movers.mfrom.label}${f.liftFrom.checked ? ' (lift available)' : ''}`,
    `To: ${movers.mto.label}${f.liftTo.checked ? ' (lift available)' : ''}`,
    `Home: ${$('[data-mover-size] input:checked').value}`,
    `Moving day: ${dayText(new Date(`${f.day.value}T00:00`).getTime())}`,
    f.notes.value.trim() ? `Notes: ${f.notes.value.trim()}` : null,
    '',
    store.profile().name ? `Name: ${store.profile().name}` : null,
    phone ? `Phone: ${showPhone(phone)}` : null,
  ].filter((l) => l !== null).join('\n');
  sendToBhejo('Packers and movers quote', message);
  store.notify({ id: `movers:${Date.now()}`, title: 'Quote request written out', body: `${shortPlace(movers.mfrom)} to ${shortPlace(movers.mto)}. Send it from your ${channel} app and Bhejo calls you.` });
  renderDots();
  toast(`Your request is open in ${channel}. Send it to get the quote.`);
});

// Help and support.
const issueForm = $('[data-issue]');
// ---------- 3D showroom ----------

let showroom = null; // the live viewer, made on the first visit
let showroomFailed = false;
let shownVehicle = 'mini';

async function renderShowroom(arg) {
  if (arg === null) return;
  const id = VEHICLES[arg] ? arg : 'mini';
  shownVehicle = id;
  const v = VEHICLES[id];
  $('[data-sr-name]').textContent = v.name;
  $('[data-sr-meta]').textContent = `Up to ${v.payload} · ${v.space}`;
  $('[data-sr-price]').innerHTML = `<small>from</small> ${rupees(v.base)}`;
  $('[data-sr-line]').textContent = v.line;
  $('[data-sr-rates]').innerHTML = [
    [`Base, first ${INCLUDED_KM} km`, rupees(v.base)],
    ['Every km after', rupees(v.perKm)],
    ['Loading helper', v.helper ? rupees(v.helper) : 'Not offered'],
    ['Average in city traffic', `${v.avgKmh} km/h`],
  ].map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('');
  $('[data-sr-load]').value = 100;
  renderLoad();

  if (showroomFailed) return;
  // The 3D starts once the page turn has landed (it would stall it), and not at all if the visitor moved on.
  await afterTurn();
  if (currentScreen() !== 'vehicle' || shownVehicle !== id) return;
  try {
    showroom ??= await createShowroom($('[data-showroom]'), { reducedMotion });
    await showroom.show(id);
    showroom.setLights(false);
    showroom.resume();
  } catch {
    // No 3D on this phone: the still picture stands in.
    showroomFailed = true;
    $('[data-showroom]').hidden = true;
    $('[data-sr-hint]').hidden = true;
    const plain = $('[data-sr-plain]');
    plain.hidden = false;
    plain.innerHTML = vehiclePicture(id, 'side', 'showroom__pic');
  }
}
function renderLoad() {
  const f = Number($('[data-sr-load]').value) / 100;
  const v = VEHICLES[shownVehicle];
  const kg = Math.round(f * v.maxKg);
  $('[data-sr-load-out]').textContent = kg >= 1000 ? `${(kg / 1000).toFixed(1)} tonnes of ${v.payload}` : `${kg} kg of ${v.payload}`;
  showroom?.setLoad(f);
}
$('[data-sr-load]').addEventListener('input', renderLoad);
$('[data-sr-book]').addEventListener('click', () => {
  book.vehicle = shownVehicle;
  go('#/book');
});
onRoute((screen) => {
  if (screen !== 'vehicle') showroom?.stop();
});

// Fares: every vehicle with its picture and rate card, and a calculator for any distance.
let calcVehicle = 'mini';
function renderFares() {
  $('[data-fares-intro]').textContent = `Each fare is a base that covers the first ${INCLUDED_KM} km, then a rate for every km after that, by road through every stop. The fare shows before you book.`;
  $('[data-fares]').innerHTML = ORDER.map((id) => {
    const v = VEHICLES[id];
    return `<li class="farecard">
      <a class="farecard__view" href="#/vehicle/${id}">${vehiclePicture(id, 'side', 'farecard__pic')}<span class="farecard__3d">View in 3D</span></a>
      <div class="farecard__body">
        <p class="farecard__name">${escapeHtml(v.name)}</p>
        <p class="farecard__meta">Up to ${escapeHtml(v.payload)} · ${escapeHtml(v.space)}</p>
        <p class="farecard__line">${escapeHtml(v.line)}</p>
        <dl class="farecard__rates">
          <div><dt>Base, first ${INCLUDED_KM} km</dt><dd>${rupees(v.base)}</dd></div>
          <div><dt>Every km after</dt><dd>${rupees(v.perKm)}</dd></div>
          <div><dt>Loading helper</dt><dd>${v.helper ? rupees(v.helper) : 'Not offered'}</dd></div>
        </dl>
      </div>
    </li>`;
  }).join('');
  $('[data-calc-vehicle]').innerHTML = ORDER.map((id) => `<label><input type="radio" name="calc" value="${id}" ${id === calcVehicle ? 'checked' : ''} /><span>${escapeHtml(VEHICLES[id].name)}</span></label>`).join('');
  renderCalc();
}
function renderCalc() {
  const km = Number($('[data-calc-km]').value);
  const v = VEHICLES[calcVehicle];
  const helperBox = $('[data-calc-helper]');
  helperBox.disabled = !v.helper;
  if (!v.helper) helperBox.checked = false;
  const helper = helperBox.checked;
  const f = fare(calcVehicle, km, helper);
  $('[data-calc-km-out]').textContent = `${km} km`;
  $('[data-calc-bill]').innerHTML = [
    [`Base fare, first ${INCLUDED_KM} km`, rupees(f.base)],
    km > INCLUDED_KM ? [`${km - INCLUDED_KM} km × ${rupees(v.perKm)}`, rupees(f.distance)] : null,
    helper ? ['Loading helper', rupees(f.help)] : null,
  ].filter(Boolean).map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('')
    + `<div class="bill__total"><dt>${escapeHtml(v.name)}, ${km} km</dt><dd>${rupees(f.total)}</dd></div>`;
}
$('[data-calc-vehicle]').addEventListener('change', (e) => {
  calcVehicle = e.target.value;
  renderCalc();
});
$('[data-calc-km]').addEventListener('input', renderCalc);
$('[data-calc-helper]').addEventListener('change', renderCalc);

function renderHelp(arg) {
  if (arg === null) return;
  const trips = store.trips();
  $('[data-issue-trip]').innerHTML = trips.map((t) => `<option value="${escapeHtml(t.ref)}">${escapeHtml(t.ref)} · ${escapeHtml(shortPlace(t.points[0].place))} to ${escapeHtml(shortPlace(t.points.at(-1).place))}</option>`).join('')
    + '<option value="">Not about a trip</option>';
  const mini = VEHICLES.mini;
  $('[data-faq-fare]').textContent = `Each vehicle has a base fare that covers the first ${INCLUDED_KM} km, then a rate for every km after that, along the road through every stop. A loading helper is added when you ask for one. For example, 10 km in a mini truck is ${rupees(mini.base)} plus ${10 - INCLUDED_KM} km at ${rupees(mini.perKm)}, which is ${rupees(fare('mini', 10, false).total)}.`;
  $('[data-faq-vehicles]').innerHTML = ORDER.map((id) => {
    const v = VEHICLES[id];
    return `<li><strong>${escapeHtml(v.name)}</strong>, up to ${escapeHtml(v.payload)}, ${escapeHtml(v.space)}. ${escapeHtml(v.line)}</li>`;
  }).join('');
  $('[data-mail]').href = `mailto:${bhejoEmail}`;
  $('[data-mail-text]').textContent = bhejoEmail;
  $('[data-issue-error]').textContent = '';
}
issueForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = issueForm.elements;
  const text = f.text.value.trim();
  if (!text) return ($('[data-issue-error]').textContent = 'Tell us what happened.');
  const t = f.ref.value ? store.trip(f.ref.value) : null;
  const phone = store.session()?.phone;
  const message = [`Problem: ${f.kind.value}`, '', text, '', phone ? `Phone: ${showPhone(phone)}` : null, t ? `\n---\n${bookingText(t)}` : null]
    .filter((l) => l !== null).join('\n');
  sendToBhejo(t ? `Problem with trip ${t.ref}` : 'Support request', message);
  f.text.value = '';
  toast(`Your message is open in ${channel}. Send it and support replies there.`);
});

// Tell a friend.
const appLink = () => `${location.origin}/app/`;
$('[data-refer-share]').addEventListener('click', () => share({ title: 'Bhejo', text: `Book a bike, 3-wheeler or truck in ${BRAND.city} with Bhejo:`, url: appLink() }));
$('[data-refer-copy]').addEventListener('click', async () => toast((await copyText(appLink())) ? 'Link copied' : 'Could not copy on this phone'));
let referFigure = false;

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
onRoute(renderInstall);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {}));
}

// ---------- Screens ----------

/** Sign in: the four vehicles take turns in the panel at the top, each named with what it carries. */
let loginTimer = 0;
let loginAt = 0;
function showLoginVehicle(k) {
  loginAt = k;
  const cars = $$('.authhero__car');
  cars.forEach((c, i) => {
    c.classList.toggle('is-on', i === k);
    c.classList.toggle('was-on', i === (k + cars.length - 1) % cars.length);
  });
  $$('[data-auth-dots] span').forEach((d, i) => d.classList.toggle('is-on', i === k));
  const v = VEHICLES[ORDER[k]];
  $('[data-auth-cap]').innerHTML = `<strong>${escapeHtml(v.name)}</strong><span>Up to ${escapeHtml(v.payload)}</span>`;
}
function renderLogin() {
  $('[data-auth-fleet]').innerHTML = ORDER.map((id) => `<span class="authhero__car">${vehiclePicture(id, 'side', 'authhero__img')}</span>`).join('');
  $('[data-auth-dots]').innerHTML = ORDER.map(() => '<span></span>').join('');
  showLoginVehicle(loginAt);
  clearInterval(loginTimer);
  if (reducedMotion) return;
  loginTimer = setInterval(() => {
    if ($('[data-screen="login"]').hidden) return clearInterval(loginTimer);
    showLoginVehicle((loginAt + 1) % ORDER.length);
  }, 2600);
}

Object.assign(SCREENS, {
  welcome: { chrome: 'none', gate: 'out', render: () => requestAnimationFrame(renderWelcome) },
  login: { chrome: 'none', gate: 'out', render: renderLogin },
  verify: { chrome: 'none', gate: 'out', render: renderVerify },
  name: { chrome: 'none' },
  home: { chrome: 'tabs', tab: 'home', render: renderHome },
  account: { chrome: 'tabs', tab: 'account', title: 'Account', render: renderAccount },
  profile: { chrome: 'back', title: 'Profile', up: '#/account', render: renderProfile },
  business: { chrome: 'back', title: 'Business details', up: '#/account', render: renderBusiness },
  addresses: { chrome: 'back', title: 'Saved addresses', up: '#/account', render: renderAddresses },
  address: { chrome: 'back', title: 'Address', up: '#/addresses', render: renderAddress },
  movers: { chrome: 'back', title: 'Packers and movers', up: '#/home', render: renderMovers },
  help: { chrome: 'back', title: 'Help and support', up: '#/account', render: renderHelp },
  fares: { chrome: 'back', title: 'Fares and vehicles', up: '#/home', render: (arg) => arg !== null && renderFares() },
  vehicle: { chrome: 'back', title: 'Vehicle in 3D', up: '#/home', render: renderShowroom },
  refer: {
    chrome: 'back',
    title: 'Tell a friend',
    up: '#/account',
    render() {
      if (!referFigure) {
        referFigure = true;
        mountFigures($('[data-screen="refer"]'));
      }
    },
  },
});

/** Where a visitor has to go first: onboarding, then sign-in, then the app. Null when they may see `name`. */
setGate((name) => {
  if (store.session()) return SCREENS[name]?.gate === 'out' ? '#/home' : null;
  if (!store.onboarded()) return name === 'welcome' ? null : '#/welcome';
  return name === 'login' || name === 'verify' ? null : '#/login';
});

// ---------- Start ----------

history.replaceState({ depth: 0 }, '');
for (const el of $$('[data-domain]')) el.textContent = BRAND.domain;
for (const el of $$('[data-city]')) el.textContent = BRAND.city;
applyTheme();
renderDays();
renderMe();
tick();
route();
updateRoute();
// The 3D fleet is drawn behind the splash on the first launch; the screen showing then picks the pictures up.
const splashAt = Date.now();
const pictures = loadPictures();
Promise.race([pictures, new Promise((r) => setTimeout(r, 2600))]).then(() => {
  setTimeout(hideSplash, Math.max(0, (reducedMotion ? 300 : 1300) - (Date.now() - splashAt)));
});
pictures.then((p) => {
  if (p && !/^#\/(search|details|cancel)\b/.test(location.hash)) route();
});

// Mouse-wheel and keyboard scrolling glide, the same as on the website (smooth.js). Touch screens scroll natively.
smoothScroll($('[data-scroller]'));

