// Smooth scrolling: one engine eases every scroll the visitor makes with a mouse or the keyboard, and every
// jump to a section, to where it is going instead of jumping there, like a heavy object settling. Touch
// screens keep their own scrolling (it is already smooth), and nothing eases when the visitor asks for less
// motion. Anything that scrolls on its own, a text box, or a map that zooms on the wheel keeps the input.

// Share of the way left covered every 1/60 s, whatever the screen's refresh rate: about 0.6 s to settle.
const EASE = 0.09;

const KEYS = { ArrowDown: 1, ArrowUp: -1, PageDown: 'page', PageUp: '-page', ' ': 'space', Home: 'home', End: 'end' };

/**
 * `el` is what scrolls: an element, or document.scrollingElement for the page.
 * Returns { to(y) } to glide anywhere, or null where the engine does not run (touch, reduced motion).
 */
export function smoothScroll(el) {
  if (!matchMedia('(pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const page = el === document.scrollingElement;
  const host = page ? window : el;
  let target = 0;
  let current = 0;
  let written = 0;
  let frame = 0;
  let last = 0;

  const max = () => el.scrollHeight - el.clientHeight;
  const clampY = (y) => Math.min(max(), Math.max(0, y));

  function scrollsItself(node) {
    for (let n = node; n && n !== el && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      // (A map that zooms on the wheel stops the event itself; one that does not lets the page scroll past it.)
      if (n.matches?.('textarea, select, [data-own-wheel]')) return true;
      if (n.scrollHeight > n.clientHeight + 1) {
        const y = getComputedStyle(n).overflowY;
        if (y === 'auto' || y === 'scroll') return true;
      }
    }
    return false;
  }

  function step(now) {
    // Someone else moved the page (dragging the scrollbar, the browser finding text): let them, and stop.
    if (Math.abs(el.scrollTop - written) > 2) {
      frame = 0;
      return;
    }
    const frames = Math.min(4, (now - (last || now - 16.67)) / 16.67);
    last = now;
    current += (target - current) * (1 - (1 - EASE) ** frames);
    if (Math.abs(target - current) < 0.5) current = target;
    if (Math.abs(current - written) >= 0.5 || current === target) {
      // Instant: the easing is this loop's; a page with CSS smooth scrolling would otherwise ease every frame again.
      el.scrollTo({ top: current, behavior: 'instant' });
      written = el.scrollTop;
    }
    frame = current === target ? 0 : requestAnimationFrame(step);
  }

  function glide(to) {
    if (!frame) {
      target = current = written = el.scrollTop;
      last = 0;
    }
    target = clampY(to);
    if (!frame && target !== current) frame = requestAnimationFrame(step);
  }

  host.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (scrollsItself(e.target)) return;
      const unit = e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? el.clientHeight : 1;
      const from = frame ? target : el.scrollTop;
      const next = clampY(from + e.deltaY * unit);
      if (next === from && !frame) return; // at an end: let the wheel go where it would
      e.preventDefault();
      glide(next);
    },
    { passive: false },
  );

  // The keyboard, when nothing focused uses the key itself (a text box, a button, the 3D view, a slider).
  const keyHost = page ? window : el;
  keyHost.addEventListener('keydown', (e) => {
    const k = KEYS[e.key];
    if (!k || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t !== document.body && t !== el && t !== document.documentElement) {
      if (t.closest?.('input, textarea, select, button, [contenteditable], canvas, [role="slider"], [role="radio"], [role="switch"], [role="listbox"], [role="combobox"], [tabindex]:not(a)')) return;
      if (e.key === ' ' && t.closest?.('a')) return;
    }
    if (!page && !el.contains(t) && t !== document.body) return;
    const from = frame ? target : el.scrollTop;
    const pageStep = el.clientHeight * 0.85;
    const by = { 1: 120, '-1': -120, page: pageStep, '-page': -pageStep, space: e.shiftKey ? -pageStep : pageStep }[k];
    e.preventDefault();
    glide(k === 'home' ? 0 : k === 'end' ? max() : from + by);
  });

  return { to: glide };
}
