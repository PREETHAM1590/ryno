// The home cards' vehicles, live: the website's 3D models turning slowly on the spot (turntable-engine.js).
// Drawn in the 3D worker where the browser can (offthread.js): each card hands its canvas over and the worker
// draws into it, so the page itself does no 3D work. Elsewhere the same engine runs on the page. Until a card has
// its first frame (or where the phone has no WebGL, or asks for less motion) it keeps its still picture.
import { offthread, offthreadRequest, onOffthread } from './offthread.js';

let seq = 0;
const cards = new Map(); // id → canvas
let engine = null; // the engine on the page, when there is no worker
let built = null;

/** Resolves when the browser has a quiet moment (or after `timeout` ms at the latest). */
const idle = (timeout = 1000) =>
  new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout }) : setTimeout(r, 40)));

/** Sends to the worker, or applies to the engine on the page. */
function tell(msg, transfer) {
  const w = offthread();
  if (w) return w.postMessage(msg, transfer ?? []);
  if (!engine) return;
  if (msg.type === 'card') engine.addCard(msg.card, msg.slot, msg.canvas);
  else if (msg.type === 'size') engine.size(msg.card, msg.w, msg.h);
  else if (msg.type === 'drop') engine.dropCard(msg.card);
  else if (msg.type === 'visible') engine.setVisible(msg.value);
}

const markLive = (id) => cards.get(id)?.classList.add('is-live');
onOffthread((m) => m.type === 'live' && markLive(m.id));

let onScreen = false;
const showing = new Set();
const report = () => tell({ type: 'visible', value: onScreen && !document.hidden });
document.addEventListener('visibilitychange', report);

const watcher = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? showing.add(e.target) : showing.delete(e.target);
    for (const el of showing) if (!el.isConnected) showing.delete(el);
    onScreen = showing.size > 0;
    report();
  })
  : null;

const sizer = typeof ResizeObserver === 'function'
  ? new ResizeObserver((entries) => {
    for (const e of entries) {
      const { width, height } = e.contentRect;
      if (width && height) tell({ type: 'size', card: Number(e.target.dataset.card), w: width, h: height });
    }
  })
  : null;

/**
 * Starts the turning vehicles in every `canvas[data-turn]` inside `root` (the home cards). Call again after the
 * cards are redrawn: the new canvases are picked up and the old ones dropped. `after`: wait for it before building
 * (on the first launch the still pictures are drawn from the same models first).
 */
export async function mountTurntables(root, { reducedMotion = false, after = null } = {}) {
  if (reducedMotion || !watcher || !sizer) return;

  // Cards no longer on the page.
  for (const [id, el] of cards) {
    if (el.isConnected) continue;
    cards.delete(id);
    showing.delete(el);
    watcher.unobserve(el);
    sizer.unobserve(el);
    tell({ type: 'drop', card: id });
  }

  const worker = offthread();
  if (!worker && !engine) {
    try {
      const { createTurntables } = await import('./turntable-engine.js');
      engine = createTurntables({ raf: requestAnimationFrame.bind(window), idle, onLive: markLive });
    } catch {
      return;
    }
  }

  for (const el of root.querySelectorAll('canvas[data-turn]')) {
    if (el.dataset.card) continue;
    const id = ++seq;
    el.dataset.card = String(id);
    cards.set(id, el);
    if (worker) {
      let off;
      try {
        off = el.transferControlToOffscreen();
      } catch {
        continue;
      }
      tell({ type: 'card', card: id, slot: el.dataset.turn, canvas: off }, [off]);
    } else {
      tell({ type: 'card', card: id, slot: el.dataset.turn, canvas: el });
    }
    watcher.observe(el);
    sizer.observe(el);
  }

  built ??= (async () => {
    await after;
    // Once the first screen has settled.
    await idle(2000);
    if (worker) {
      try {
        await offthreadRequest('build');
      } catch {}
    } else {
      await engine.build();
    }
  })();
}
