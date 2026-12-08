// The two-lane ticker: like two-way traffic, one lane carries what every trip comes with, the other what we
// move, driving past in opposite directions with a dashed road line between them. Shared by the website and
// the app (styles in flair.css). Every line here is something Bhejo already offers on the site or in the app.

const LANES = [
  ['Live tracking', 'Fare upfront', 'Pickup code at handover', 'GST invoice', 'Loading helper', 'UPI, card or cash'],
  ['Small parcels', 'Shop restocks', 'House shifting', 'Business dispatch', 'Inter-city part load', 'Bike to 14 ft truck'],
];

const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Fills `el` (an empty element) with the two lanes. Each lane holds its words four times over, so it loops seamlessly. */
export function mountTicker(el, { label = 'What comes with every Bhejo trip, and what we move' } = {}) {
  const lane = (items, i) => {
    // Screen readers hear each line once: only the first pass of the first copy is exposed.
    const run = (hidden) =>
      `<ul class="ticker__run"${hidden ? ' aria-hidden="true"' : ''}>${[...items, ...items]
        .map((t, n) => `<li${!hidden && n >= items.length ? ' aria-hidden="true"' : ''}>${esc(t)}<span class="ticker__truck" aria-hidden="true"></span></li>`)
        .join('')}</ul>`;
    return `<div class="ticker__lane ticker__lane--${i ? 'right' : 'left'}"><div class="ticker__track">${run(false)}${run(true)}</div></div>`;
  };
  el.classList.add('ticker');
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', label);
  el.innerHTML = `<div class="ticker__band">${lane(LANES[0], 0)}<span class="ticker__line" aria-hidden="true"></span>${lane(LANES[1], 1)}</div>`;
}
