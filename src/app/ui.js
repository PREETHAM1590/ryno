// What every part of the app shares: the store, small DOM helpers, money and distance in words, toasts, maps,
// messages to Bhejo, and the router that picks a screen from the address hash.
import { BRAND } from '../brand.js';
import { createStore } from './store.js';
import { createAppMap } from './map.js';
import { pictures } from './renders.js';
import { ROAMERS, nearbyLoops } from './fleet.js';
import { roadRouteThrough } from '../trip.js';

export const store = createStore();
export { BRAND };

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const rupees = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
export const km1 = (km) => (km < 10 ? km.toFixed(1) : Math.round(km).toString());
export const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || BRAND.accent;
export const shortPlace = (p) => p?.name || p?.label?.split(',')[0] || '';
export const timeText = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
export const dateText = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const dayText = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

let toastTimer = 0;
export function toast(text) {
  const el = $('[data-toast]');
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 3400);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Shares through the phone's share sheet, or copies when there is none. */
export async function share({ title, text, url }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  toast((await copyText(url ? `${text} ${url}` : text)) ? 'Copied, ready to paste' : 'Could not copy on this phone');
}

/** Bookings, quotes and issues go to Bhejo as a written-out message: WhatsApp when there is a number, else email. */
export const channel = BRAND.whatsapp ? 'WhatsApp' : 'email';
export const bhejoEmail = `hello@${BRAND.domain}`;
export function sendToBhejo(subject, message) {
  if (BRAND.whatsapp) window.open(`https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
  else location.href = `mailto:${bhejoEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}

/** A button that asks for a second tap within four seconds before it acts. The words change on `label`. */
export function twoTap(button, idle, armed, act, label = button) {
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

export function factsHtml(rows) {
  return rows
    .filter(([, v]) => v)
    .map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`)
    .join('');
}

// ---------- Maps, one per name, created the first time they are seen ----------

const maps = {};
export async function mapFor(name, options) {
  // A map is heavy to make and to resize: not while a page turn is moving, or the turn stutters.
  await afterTurn();
  maps[name] ??= createAppMap($(`[data-map="${name}"]`), accent, options);
  const map = await maps[name];
  requestAnimationFrame(() => map.resize());
  return map;
}

/**
 * Demo vehicles driving the roads around `place` on `map`, or none with null. Resolves to how many show:
 * none until the 3D pictures are ready. A later call wins over one still fetching its roads.
 */
// Each picture is framed on its own vehicle, so the sizes set the scale between them: a bike small, a truck big.
const ROAM_SIZE = { bike: 50, trike: 58, mini: 68, truck: 84 };
const roamTurn = new WeakMap();
export async function roamNear(map, place) {
  const turn = (roamTurn.get(map) ?? 0) + 1;
  roamTurn.set(map, turn);
  const pics = pictures();
  if (!place || !pics) {
    map.roam(null);
    return 0;
  }
  const loops = await nearbyLoops(place, (points) => roadRouteThrough(points));
  if (roamTurn.get(map) !== turn) return 0;
  map.roam(ROAMERS.map((r) => ({ ...loops[r.loop], offset: r.offset, speed: r.speed, sprite: pics[r.vehicle].sprite, picture: pics[r.vehicle].top, size: ROAM_SIZE[r.vehicle] })));
  return ROAMERS.length;
}

// A delivery takes ten screens: Search (book), Vehicle (pick) and Checkout (review) to book it, in book.js,
// then Match, Arrive, Load, Track, Handover, Pay and Delivered, which the trip screen turns through as the
// trip goes, in track.js.

// ---------- Router ----------

/**
 * Screens register themselves: { chrome: 'tabs' | 'back' | 'none', title, tab, up, gate: 'out', render(arg) },
 * where arg is what follows the screen's name in the hash, or null when an overlay opens on top of it.
 * Overlays (search, sheets) register { on(arg) → the screen they sit on, open(arg), close() }.
 */
export const SCREENS = {};
export const OVERLAYS = {};

// Each history entry remembers how many app screens lie behind it, so Back inside the app never leaves it,
// and screens slide in from the right going forward and from the left going back.
let depth = 0;
let replacing = false;
let shown = null;
let gate = () => null;
export const setGate = (fn) => (gate = fn);

export function go(hash, replace = false) {
  if (location.hash === hash) return route();
  replacing = replace;
  if (replace) location.replace(hash);
  else location.hash = hash;
}

/** Steps back when the screen was opened from inside the app, otherwise goes to the fallback. */
export function back(fallback = '#/home') {
  if (history.state?.depth > 0) history.back();
  else go(fallback, true);
}

export const currentScreen = () => shown;

export function route() {
  const [, name = '', rawArg = ''] = location.hash.match(/^#\/([a-z]+)\/?(.*)$/) ?? [];
  const arg = decodeURIComponent(rawArg);
  const redirect = gate(name);
  if (redirect) return go(redirect, true);
  if (!SCREENS[name] && !OVERLAYS[name]) return go('#/home', true);

  const before = depth;
  if (typeof history.state?.depth !== 'number') history.replaceState({ depth: replacing ? depth : depth + 1 }, '');
  depth = history.state.depth;
  const direction = replacing ? 'none' : depth > before ? 'forward' : depth < before ? 'back' : 'none';
  replacing = false;

  const overlay = OVERLAYS[name];
  const screen = overlay ? overlay.on(arg) : name;
  const cfg = SCREENS[screen];

  // How the new screen arrives: between tabs it fades; otherwise it is pushed in from the right, or slides
  // back from the left. A step that replaces the one before (welcome, sign-in, the code) still moves forward.
  let motion = 'none';
  if (shown && shown !== screen && !reducedMotion) {
    if (cfg.tab && SCREENS[shown]?.tab) motion = 'fade';
    else motion = direction === 'back' ? 'back' : 'forward';
  }
  const update = (slide) => show(screen, cfg, overlay, arg, name, motion, slide);
  // Between tabs the screen fades in by itself, without a page-turn snapshot, so the tab bar stays live and
  // its pill can be seen sliding to the new tab (glide.js).
  if (motion !== 'none' && motion !== 'fade' && typeof document.startViewTransition === 'function') pageTurn(motion, update);
  else update(motion);
}

function show(screen, cfg, overlay, arg, name, motion, slide = motion) {
  if (shown !== screen) {
    for (const el of $$('[data-screen]')) el.hidden = el.dataset.screen !== screen;
    const el = $(`[data-screen="${screen}"]`);
    el.classList.remove('is-forward', 'is-back', 'is-fade');
    // Without view transitions: the new screen alone slides in.
    if (slide === 'forward' || slide === 'back' || slide === 'fade') {
      void el.offsetWidth;
      el.classList.add(`is-${slide}`);
    }
    $('[data-scroller]').scrollTop = 0;
    shown = screen;
  }

  document.body.dataset.view = screen;
  document.body.dataset.chrome = cfg.chrome;
  $('[data-title]').textContent = cfg.title ?? '';
  const home = screen === 'home';
  $('[data-bar-mark]').hidden = !home;
  $('[data-bar-home]').hidden = !home;
  $('[data-back]').hidden = cfg.chrome !== 'back';
  for (const a of $$('[data-tab]')) {
    if (a.dataset.tab === cfg.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  for (const [key, o] of Object.entries(OVERLAYS)) if (key !== name) o.close();
  // The screen renders first, so an overlay opened on it sees it up to date. Under an overlay it gets null:
  // keep showing what it showed.
  cfg.render?.(overlay ? null : arg);
  overlay?.open(arg);
  for (const fn of afterRoute) fn(screen);
}

const afterRoute = [];
export const onRoute = (fn) => afterRoute.push(fn);

// ---------- Page turns ----------
// The browser keeps a picture of the screen being left while the next one is drawn, so both move together:
// the next screen slides over the last, which drifts aside and dims (app.css, "Page turns").
let turning = null;
let turned = Promise.resolve();

/**
 * Resolves once the page turn under way (if any) has finished, on the next frame. Heavy work a screen
 * starts (a map, the 3D showroom) waits for it, so the turn itself runs at full frame rate.
 */
export const afterTurn = () => turned.then(() => new Promise((r) => requestAnimationFrame(() => r())));

/** Turns the page inside a screen: `fn` changes it to its next stage, which slides in like a new screen. */
export function turn(motion, fn) {
  if (reducedMotion || typeof document.startViewTransition !== 'function') return fn();
  pageTurn(motion, () => fn());
}

function pageTurn(motion, update) {
  const root = document.documentElement;
  turning?.skipTransition();
  root.dataset.turn = motion;
  const t = document.startViewTransition(() => update('none'));
  turning = t;
  // A turn cut short by the next one (two taps in quick succession) is not an error.
  t.ready.catch(() => {});
  turned = t.finished.catch(() => {});
  t.finished.finally(() => {
    if (turning !== t) return;
    turning = null;
    delete root.dataset.turn;
  });
}

// The top bar takes a tint once the screen scrolls under it (app.css).
const scroller = $('[data-scroller]');
scroller.addEventListener('scroll', () => {
  const under = scroller.scrollTop > 4;
  if (under !== ('scrolled' in document.body.dataset)) document.body.toggleAttribute('data-scrolled', under);
}, { passive: true });

$('[data-back]').addEventListener('click', () => back(SCREENS[shown]?.up ?? '#/home'));
addEventListener('hashchange', route);
