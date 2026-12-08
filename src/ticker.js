// The ticker: one tilted band where what every trip comes with, and what we move, drive past in a single
// lane, a small truck between each. Website only (styles in flair.css). Every line is something Bhejo
// already offers on the site or in the app.

const ITEMS = [
  'Live tracking', 'Fare upfront', 'Pickup code at handover', 'GST invoice', 'Loading helper', 'UPI, card or cash',
  'Small parcels', 'Shop restocks', 'House shifting', 'Business dispatch', 'Inter-city part load', 'Bike to 14 ft truck',
];

const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Fills `el` (an empty element) with the band. The words run twice, so the loop is seamless. */
export function mountTicker(el, { label = 'What comes with every Bhejo trip, and what we move' } = {}) {
  // Screen readers hear each line once: the second run is only there to close the loop.
  const run = (hidden) =>
    `<ul class="ticker__run"${hidden ? ' aria-hidden="true"' : ''}>${ITEMS.map(
      (t) => `<li>${esc(t)}<span class="ticker__truck" aria-hidden="true"></span></li>`,
    ).join('')}</ul>`;
  el.classList.add('ticker');
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', label);
  el.innerHTML = `<div class="ticker__band"><div class="ticker__lane"><div class="ticker__track">${run(false)}${run(true)}</div></div></div>`;
}
