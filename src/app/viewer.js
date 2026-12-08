// The 3D showroom: one of the website's vehicle models, live, on a turntable. Drag to turn it; open its load
// space, fill it, switch its lights on for night, or run its wheels. Draws only while it is on screen.
// The drawing (viewer-engine.js) runs in the 3D worker where the browser can (offthread.js), so building a model
// never stalls the screen; here are the stage's drags, size and visibility, passed on to it.
import { offthread, offthreadRequest } from './offthread.js';

/** Lets a frame be drawn before the next piece of work, so the setup comes in short steps and not one long stall. */
const breathe = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

/** The engine on the page, or a stand-in that passes every call to the worker. Throws where 3D cannot be drawn. */
async function engineFor(canvas, reducedMotion) {
  const worker = offthread();
  if (worker) {
    const off = canvas.transferControlToOffscreen();
    await offthreadRequest('sr-init', { canvas: off, reducedMotion }, [off]);
    const call = (op, ...args) => worker.postMessage({ type: 'sr', op, args });
    return {
      show: (id) => offthreadRequest('sr-show', { vehicle: id }),
      setBay: (open) => call('setBay', open),
      setLights: (on) => call('setLights', on),
      setDrive: (on) => call('setDrive', on),
      setLoad: (f) => call('setLoad', f),
      stop: () => call('stop'),
      resume: () => call('resume'),
      size: (w, h) => call('size', w, h),
      setOnScreen: (on) => call('setOnScreen', on),
      dragStart: (x) => call('dragStart', x),
      dragMove: (x) => call('dragMove', x),
      dragEnd: () => call('dragEnd'),
    };
  }
  const { createShowroomEngine } = await import('./viewer-engine.js');
  return createShowroomEngine(canvas, {
    reducedMotion,
    raf: requestAnimationFrame.bind(window),
    cancel: cancelAnimationFrame.bind(window),
    breathe,
  });
}

export async function createShowroom(canvas, { reducedMotion = false } = {}) {
  const engine = await engineFor(canvas, reducedMotion);

  // Drag to turn: the turntable stops while held and for a few seconds after.
  let dragging = false;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    engine.dragStart(e.clientX);
  });
  canvas.addEventListener('pointermove', (e) => dragging && engine.dragMove(e.clientX));
  const release = () => {
    dragging = false;
    engine.dragEnd();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // Its size, and whether it is on screen (not on a hidden screen, not in a hidden tab).
  let seen = true;
  const report = () => engine.setOnScreen(seen && !document.hidden);
  new ResizeObserver(([e]) => {
    const { width, height } = e.contentRect;
    seen = width > 0 && height > 0;
    if (seen) engine.size(width, height);
    report();
  }).observe(canvas);
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    report();
  }).observe(canvas);
  document.addEventListener('visibilitychange', report);

  return {
    show: (id) => engine.show(id),
    setBay: (open) => engine.setBay(open),
    setLights: (on) => engine.setLights(on),
    setDrive: (on) => engine.setDrive(on),
    setLoad: (f) => engine.setLoad(f),
    stop: () => engine.stop(),
    resume: () => engine.resume(),
  };
}
