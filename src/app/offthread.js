// The 3D worker (offthread.worker.js): the vehicles are built and drawn there, off the page, so building a model
// (100 to 250 ms of geometry and painted textures each) never holds up a tap, a scroll or a screen change.
// Where the browser cannot draw 3D in a worker, offthread() is null and the callers do the work on the page.

let worker = null;
let broken = false;
let seq = 0;
const waiting = new Map();
const listeners = new Set();

let can = null;
/** Workers, canvases handed to them, and 3D in an off-screen canvas (Safari before 17 has the first two only). */
function supported() {
  if (can !== null) return can;
  can = false;
  try {
    if (typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function') return can;
    if (typeof HTMLCanvasElement.prototype.transferControlToOffscreen !== 'function') return can;
    const probe = new OffscreenCanvas(1, 1);
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    can = !!gl;
  } catch {}
  return can;
}

/** The worker, started on first use, or null where it cannot help. */
export function offthread() {
  if (broken || !supported()) return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./offthread.worker.js', import.meta.url), { type: 'module', name: 'bhejo-3d' });
  } catch {
    broken = true;
    return null;
  }
  worker.postMessage({ type: 'init', ratio: Math.min(window.devicePixelRatio || 1, 1.5) });
  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'reply') {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (w) data.error ? w.reject(new Error(data.error)) : w.resolve(data.value);
      return;
    }
    for (const fn of listeners) fn(data);
  });
  worker.addEventListener('error', () => {
    broken = true;
    for (const w of waiting.values()) w.reject(new Error('3D worker failed'));
    waiting.clear();
  });
  return worker;
}

/** Asks the worker for something: null where there is no worker, a rejection if it fails. */
export function offthreadRequest(type, payload = {}, transfer = []) {
  const w = offthread();
  if (!w) return Promise.resolve(null);
  const id = ++seq;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    w.postMessage({ ...payload, type, id }, transfer);
  });
}

/** Messages the worker sends on its own (a card drawn for the first time). */
export const onOffthread = (fn) => listeners.add(fn);
