// The 3D worker (offthread.js): draws the vehicle pictures on the first launch, runs the home cards' turning
// vehicles and the 3D showroom, so none of them ever holds up the page.
import './worker-env.js';
import fontUrl from '@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2?url';
import { createTurntables } from './turntable-engine.js';

// The number plates and liveries are lettered in the brand font, which a worker has to load for itself.
const fontReady = (async () => {
  try {
    const face = new FontFace('Archivo Variable', `url(${fontUrl})`, { weight: '100 900', stretch: '62% 125%' });
    self.fonts.add(face);
    await face.load();
  } catch {}
})();

const raf = typeof requestAnimationFrame === 'function'
  ? (fn) => requestAnimationFrame(fn)
  : (fn) => setTimeout(() => fn(performance.now()), 16);

let turntables = null;
const tt = () => (turntables ??= createTurntables({ raf, onLive: (id) => self.postMessage({ type: 'live', id }) }));

const reply = (id, value, error) => self.postMessage({ type: 'reply', id, value, error });

let showroom = null;
const cancel = typeof cancelAnimationFrame === 'function' ? (f) => cancelAnimationFrame(f) : (f) => clearTimeout(f);

self.onmessage = async ({ data: m }) => {
  switch (m.type) {
    case 'init':
      self.devicePixelRatio = m.ratio;
      break;
    case 'pictures':
      try {
        await fontReady;
        const { drawPictures } = await import('./renders-draw.js');
        reply(m.id, await drawPictures());
      } catch (e) {
        reply(m.id, null, String(e?.message ?? e));
      }
      break;
    case 'card':
      tt().addCard(m.card, m.slot, m.canvas);
      break;
    case 'size':
      tt().size(m.card, m.w, m.h);
      break;
    case 'drop':
      tt().dropCard(m.card);
      break;
    case 'visible':
      tt().setVisible(m.value);
      break;
    case 'sr-init':
      try {
        await fontReady;
        const { createShowroomEngine } = await import('./viewer-engine.js');
        showroom = createShowroomEngine(m.canvas, { reducedMotion: m.reducedMotion, raf, cancel });
        await showroom;
        reply(m.id, true);
      } catch (e) {
        showroom = null;
        reply(m.id, null, String(e?.message ?? e));
      }
      break;
    case 'sr-show':
      try {
        await (await showroom).show(m.vehicle);
        reply(m.id, true);
      } catch (e) {
        reply(m.id, null, String(e?.message ?? e));
      }
      break;
    case 'sr':
      // Calls that arrive while it is still being set up wait for it, in order.
      showroom?.then((sr) => sr[m.op]?.(...m.args));
      break;
    case 'build':
      try {
        await fontReady;
        await tt().build();
        reply(m.id, true);
      } catch (e) {
        reply(m.id, null, String(e?.message ?? e));
      }
      break;
  }
};
