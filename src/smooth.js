// Smooth wheel scrolling: each turn of a mouse wheel eases the page to where it is going instead of jumping
// there, a little like a heavy object settling. Only with a mouse (touch screens already scroll smoothly) and
// never when the visitor asks for less motion. Anything that scrolls on its own, or zooms on the wheel (a map),
// keeps the wheel to itself.

// Share of the way left covered every 1/60 s, whatever the screen's refresh rate: about half a second to settle.
const EASE = 0.085;

/** `el` is what scrolls: an element, or document.scrollingElement for the page. */
export function smoothWheel(el) {
  if (!matchMedia('(pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const page = el === document.scrollingElement;
  const host = page ? window : el;
  let target = 0;
  let current = 0;
  let written = 0;
  let frame = 0;

  const max = () => el.scrollHeight - el.clientHeight;

  function scrollsItself(node) {
    for (let n = node; n && n !== el && n !== document.body; n = n.parentElement) {
      // (A map that zooms on the wheel stops the event itself; one that does not lets the page scroll past it.)
      if (n.matches?.('textarea, select, [data-own-wheel]')) return true;
      if (n.scrollHeight > n.clientHeight + 1) {
        const y = getComputedStyle(n).overflowY;
        if (y === 'auto' || y === 'scroll') return true;
      }
    }
    return false;
  }

  let last = 0;
  function step(now) {
    // Someone else moved the page (a link, a jump to the top, the keyboard): let them, and stop.
    if (Math.abs(el.scrollTop - written) > 2) {
      frame = 0;
      return;
    }
    const frames = Math.min(4, (now - (last || now - 16.67)) / 16.67);
    last = now;
    current += (target - current) * (1 - (1 - EASE) ** frames);
    if (Math.abs(target - current) < 0.5) current = target;
    if (Math.abs(current - written) < 0.5 && current !== target) {
      // Under a pixel this frame: keep easing without writing, so the page never stalls on rounding.
      frame = requestAnimationFrame(step);
      return;
    }
    // Instant: the easing is this loop's; a page with CSS smooth scrolling would otherwise ease every frame again.
    el.scrollTo({ top: current, behavior: 'instant' });
    written = el.scrollTop;
    frame = current === target ? 0 : requestAnimationFrame(step);
  }

  host.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (scrollsItself(e.target)) return;
      const unit = e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? el.clientHeight : 1;
      if (!frame) {
        target = current = written = el.scrollTop;
        last = 0;
      }
      const next = Math.min(max(), Math.max(0, target + e.deltaY * unit));
      if (next === target && !frame) return; // at an end: let the wheel go where it would
      e.preventDefault();
      target = next;
      if (!frame) frame = requestAnimationFrame(step);
    },
    { passive: false },
  );
}
