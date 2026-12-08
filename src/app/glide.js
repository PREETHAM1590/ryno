// The sliding pill: in the tab bar and in every segmented selector, the tinted pill behind the chosen option
// glides from the last choice to the new one instead of jumping (styles in app.css, "Sliding pills").
import { $, $$, onRoute } from './ui.js';

/** The pill inside `box`, made the first time it is needed (a selector rebuilt by script loses it). */
function pillIn(box, cls) {
  let pill = box.querySelector(`:scope > .${cls}`);
  if (!pill) {
    pill = document.createElement('span');
    pill.className = cls;
    pill.setAttribute('aria-hidden', 'true');
    box.prepend(pill);
  }
  return pill;
}

/**
 * Moves the pill over `target` (an element inside `box`). It glides when it was already showing, and is simply
 * put there when the selector has just appeared, so a screen never opens with a pill sliding in from nowhere.
 */
function place(box, pill, target) {
  if (!target || !box.offsetParent) {
    pill.hidden = true;
    return;
  }
  const b = box.getBoundingClientRect();
  const r = target.getBoundingClientRect();
  if (!r.width) return;
  const jump = pill.hidden || !pill.dataset.placed;
  if (jump) pill.style.transition = 'none';
  pill.hidden = false;
  pill.style.width = `${r.width}px`;
  pill.style.height = `${r.height}px`;
  pill.style.transform = `translate(${r.left - b.left - box.clientLeft}px, ${r.top - b.top - box.clientTop}px)`;
  pill.dataset.placed = '1';
  if (jump) {
    void pill.offsetWidth;
    pill.style.transition = '';
  }
}

// ---------- Tab bar: the pill sits behind the current tab's icon ----------

const tabs = $('[data-tabs]');
function placeTab() {
  const pill = pillIn(tabs, 'tabs__pill');
  const current = tabs.querySelector('a[aria-current="page"] .icon');
  // The bar hides on screens without tabs; coming back, the pill is put straight in place.
  if (!tabs.offsetParent) delete pill.dataset.placed;
  place(tabs, pill, current);
}

// ---------- Segmented selectors ----------

function placeSegmented(box) {
  const pill = pillIn(box, 'segmented__pill');
  if (!box.offsetParent) delete pill.dataset.placed;
  place(box, pill, box.querySelector('input:checked + span'));
}
const placeAllSegmented = () => $$('.segmented').forEach(placeSegmented);

document.addEventListener('change', (e) => {
  const box = e.target.closest?.('.segmented');
  if (box) placeSegmented(box);
});

onRoute(() => {
  placeTab();
  placeAllSegmented();
});
const placeAll = () => {
  placeTab();
  placeAllSegmented();
};
addEventListener('resize', placeAll);
// The labels change width once the app's font has loaded.
document.fonts?.ready.then(placeAll);

/** For code that checks an option itself (no change event): puts the selector's pill on it. */
export const glideSegmented = (box) => placeSegmented(box);
