// Lets the 3D scene code, written for the page, run in a worker (offthread.worker.js): the canvases it makes for its
// textures are off-screen ones, and the screen density is whatever the page says it is.
if (typeof document === 'undefined') {
  self.window = self;
  self.devicePixelRatio ??= 1;
  self.document = {
    createElement(tag) {
      if (tag !== 'canvas') throw new Error(`No <${tag}> in a worker`);
      return new OffscreenCanvas(1, 1);
    },
  };
}
