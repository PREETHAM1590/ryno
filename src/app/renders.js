// The app's vehicle pictures are the website's own 3D models, drawn once off screen: a three-quarter view for the
// vehicle cards and a view from straight above for the tracking map, where it turns to face the road.
// Drawn on the first launch, in the 3D worker where the browser can (renders-draw.js), and kept on the phone, so
// later launches show them at once.
import { offthreadRequest } from './offthread.js';

const KEY = 'bhejo-app-renders-v4';
/** Map sprites: frames round the compass, each this many pixels square, looked at from this angle above. */
export const SPRITE_FRAMES = 16;
export const SPRITE_PX = 160;
export const SPRITE_PITCH = 52;

/** The sprite frame for a heading in degrees clockwise from north. */
export const spriteFrame = (heading) => Math.round((((heading % 360) + 360) % 360) / (360 / SPRITE_FRAMES)) % SPRITE_FRAMES;

/** A map marker showing a vehicle sprite at one frame; the outer span stands it up on a tilted map. */
export const spriteHtml = (sheet, size, frame = 0) => `<span class="sprite3d" style="width:${size}px;height:${size}px"><span class="sprite3d__img" style="background-image:url(${sheet});background-size:${SPRITE_FRAMES * 100}% 100%;background-position:${((frame / (SPRITE_FRAMES - 1)) * 100).toFixed(4)}% 0"></span></span>`;

/** Turns a sprite marker to a heading. */
export function setSpriteHeading(markerEl, heading) {
  const img = markerEl?.querySelector('.sprite3d__img');
  if (img) img.style.backgroundPosition = `${((spriteFrame(heading) / (SPRITE_FRAMES - 1)) * 100).toFixed(4)}% 0`;
}
const IDS = ['bike', 'trike', 'mini', 'truck'];
let job = null;
let ready = null;

/** The pictures once drawn, or null before that (and where the phone cannot draw 3D). */
export const pictures = () => ready;

/** { bike: { side, top }, … } — resolves to null when WebGL is not available. */
export function loadPictures() {
  job ??= (async () => {
    try {
      // Earlier pictures: loosely framed (v1), without the turning map sprites (v2), the old key (v3).
      localStorage.removeItem('bhejo-app-renders-v1');
      localStorage.removeItem('bhejo-app-renders-v2');
      localStorage.removeItem('bhejo-app-renders-v3');
    } catch {}
    try {
      const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (kept && IDS.every((id) => kept[id]?.side && kept[id]?.top && kept[id]?.sprite && kept[id]?.spriteEmpty)) {
        // An earlier build kept a turntable strip here too; the home cards turn live now, so drop it.
        if (IDS.some((id) => kept[id].turn)) {
          for (const id of IDS) delete kept[id].turn;
          try {
            localStorage.setItem(KEY, JSON.stringify(kept));
          } catch {}
        }
        return (ready = kept);
      }
    } catch {}
    try {
      // In the worker if it can draw 3D there; on the page, in short steps, if not.
      let drawn;
      try {
        drawn = await offthreadRequest('pictures');
      } catch {
        drawn = undefined;
      }
      ready = drawn ?? (await (await import('./renders-draw.js')).drawPictures());
      try {
        localStorage.setItem(KEY, JSON.stringify(ready));
      } catch {}
    } catch {
      ready = null;
    }
    return ready;
  })();
  return job;
}

/** An <img> of a vehicle, or its plain icon until the pictures are ready. */
export function vehiclePicture(id, kind = 'side', cls = '') {
  const url = ready?.[id]?.[kind];
  return url
    ? `<img class="${cls}" src="${url}" alt="" decoding="async" />`
    : `<span class="${cls} is-pending" aria-hidden="true"></span>`;
}
