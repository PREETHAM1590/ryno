// Hairline figures (https://github.com/lucasmarkes/hairline, engine inlined in ./figures/hl.js):
// isometric line drawings that answer the pointer. Strokes follow the container's `color`,
// the single highlight follows `--accent`, and plates take the page's own background.
import HL from "./figures/hl.js";
import parcel from "./figures/parcel.js";
import truck from "./figures/truck.js";
import route from "./figures/route.js";

const FIGURES = { say: parcel, driver: truck, follow: route };

const STYLE = `
[data-figure]{
  display:block;position:relative;aspect-ratio:5/4;width:100%;touch-action:pan-y;
  --figure-plate-now:var(--figure-plate,var(--figure-plate-auto,#fff));
  --hairline-plate:var(--figure-plate-now);
  --hairline-hi:var(--accent,currentColor);
  --hairline-edge:color-mix(in srgb,currentColor 70%,var(--figure-plate-now));
  --hairline-mid:color-mix(in srgb,currentColor 46%,var(--figure-plate-now));
  --hairline-lo:color-mix(in srgb,currentColor 26%,var(--figure-plate-now));
}`;

const live = new Map();
let styled = false;
let watching = false;

/** The nearest opaque background above an element: what a plate has to match to look cut out of the page. */
function ground(el) {
  for (let n = el; n; n = n.parentElement) {
    const c = getComputedStyle(n).backgroundColor;
    if (c && c !== "transparent" && !/rgba?\([^)]*,\s*0\)$|\/\s*0\)$/.test(c)) return c;
  }
  return getComputedStyle(document.documentElement).colorScheme.includes("dark") ? "#08090a" : "#fff";
}

function syncPlates() {
  for (const el of live.keys()) el.style.setProperty("--figure-plate-auto", ground(el.parentElement || el));
}

/** Plates are opaque, so they are re-read when the page changes theme (class, attribute or system setting). */
function watchTheme() {
  if (watching) return;
  watching = true;
  const later = () => { syncPlates(); setTimeout(syncPlates, 450); };
  const mo = new MutationObserver(later);
  for (const n of [document.documentElement, document.body]) mo.observe(n, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", later);
}

function mountOne(el) {
  const def = FIGURES[el.dataset.figure];
  if (!def || live.has(el)) return;
  el.setAttribute("data-hairline", def.name);
  el.setAttribute("aria-hidden", "true");
  el.style.setProperty("--figure-plate-auto", ground(el.parentElement || el));
  const svg = HL.mk("svg", { viewBox: "0 0 400 320", "aria-hidden": "true", focusable: "false" }, el);
  const handle = def.mount({ stage: el, svg, read: { textContent: "" } }, def.range[1]);
  live.set(el, handle);
}

/** Mounts a figure in every [data-figure="say" | "driver" | "follow"] under root. Returns a function that removes them. */
export function mountFigures(root = document) {
  if (!styled) {
    styled = true;
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);
  }
  HL.inject(document);
  const found = [...root.querySelectorAll("[data-figure]")];
  found.forEach(mountOne);
  watchTheme();
  return () => {
    for (const el of found) {
      live.get(el)?.destroy();
      live.delete(el);
      el.removeAttribute("data-hairline");
    }
  };
}
