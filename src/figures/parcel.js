import HL from "./hl.js";

/* Figure source: .hoplite/artifacts/hairline/parcel.js, unchanged but for these imports and the export. */
const hairline = (figure) => figure;

/**
 * Parcel: an open carton on the ground, its far flaps leaning back and its
 * front flap flopped out, with a map pin standing in it. The pointer's distance
 * to the carton, measured from its resting lid, is the answer: the closer, the
 * wider the far flaps fall open and the higher the pin climbs out. One spring.
 * The slider is the reach, in viewBox units.
 *
 * The pattern: a continuous field around one object. A spring, a falloff by
 * distance from a point that never moves, and a body painted in two halves so
 * the pin can stand inside it.
 */
const {
  Cam, clamp, facing, fillet, fit, hull, lerp, open, poly, proj, rad, ringAt, rrect, run,
  spring, stepS, disposer, mk, place, pointer, reflect, register,
} = HL;

const W = 76, D = 52, H = 34, WT = 1.8, FL = D / 2, FM = 20, PR = 11, PH = 27;
const ZLO = 20, ZHI = 56;

/** The pin, upright and facing the viewer: a teardrop whose tip is the origin. */
const DROP = (() => {
  const pts = [[0, 0]];
  for (let k = 0; k <= 20; k++) { const b = rad(66 + (228 * k) / 20); pts.push([PR * Math.sin(b), -PH + PR * Math.cos(b)]); }
  return pts;
})();

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let R = value, over = false;

  const C = Cam(45, 0.5, 2.45);
  fit(C, [[0, 0, 0], [W, D, 0], [W, 0, 0], [0, D, 0], [0, 0, H + FL], [W, D, ZHI + 36]], 200, 164);
  const P = proj(C), front = facing(C);
  const outer = rrect(0, 0, W, D, 5, 6), inner = rrect(WT, WT, W - WT, D - WT, 3.2, 6);
  const lr = (pts) => (pts[0][0] <= pts[pts.length - 1][0] ? pts : pts.slice().reverse());

  const g = mk("g", {}, svg);
  reflect(svg, g, P, front, outer, 0, 14);
  mk("path", { d: poly(hull(ringAt(P, outer, 0).concat(ringAt(P, outer, H)))), class: "sil" }, g);
  mk("path", { d: poly(ringAt(P, inner, H)), class: "nf" }, g);
  mk("path", { d: open(ringAt(P, run(inner, (q) => !front(q)), 3)), class: "nf lo" }, g);

  // A flap hinged on an edge: (u, s) is along the hinge and out from it; w maps those to the world at angle th.
  const flap = (a, b, rs) => fillet([[0, 0], [a, 0], [a, b], [0, b]], rs);
  const fFar = flap(W, FL, [1, 1, 5, 5]), fLeft = flap(D - 2 * WT, FM, [1, 1, 4, 4]), fNear = flap(W - 8, 20, [1, 1, 4, 4]);
  const wFar = (th) => ([u, s]) => P(u, s * Math.cos(rad(th)), H + s * Math.sin(rad(th)));
  const wLeft = (th) => ([u, s]) => P(s * Math.cos(rad(th)), WT + u, H + s * Math.sin(rad(th)));
  const wNear = (th) => ([u, s]) => P(u + 4, D - s * Math.cos(rad(th)), H + s * Math.sin(rad(th)));
  const mkFlap = (shape, cls = "") => ({ face: mk("path", { class: cls }, g), fold: mk("path", { class: "nf lo" }, g), shape });
  const lefty = mkFlap(fLeft), far = mkFlap(fFar), pin = mk("g", {}, g);
  const head = mk("path", { class: "hi" }, pin), eye = mk("ellipse", { rx: 4, ry: 4, class: "hi" }, pin);
  const nearBody = mk("g", {}, g), nearFlap = mkFlap(fNear, "sil");

  // the near wall, one opaque piece from the rim's inner edge to the floor, with a hand slot cut into it
  const iF = lr(ringAt(P, run(inner, front), H)), oT = lr(ringAt(P, run(outer, front), H)), oB = lr(ringAt(P, run(outer, front), 0));
  const slot = (r) => poly(rrect(W / 2 - r * 10, 5, W / 2 + r * 10, 5 + r * 5, r * 2.4, 5).map((q) => P(q.u, D, q.v)));
  for (const [d, cls] of [
    [poly([...iF, oT[oT.length - 1], ...oB.slice().reverse(), oT[0]]), "fo"], [open(oT), "nf lo"], [open(iF), "nf"],
    [open([oT[0], ...oB, oT[oT.length - 1]]), "nf sil"], [slot(1), "nf"], [slot(0.7), "nf lo"],
  ]) mk("path", { d, class: cls }, nearBody);
  g.append(nearFlap.face, nearFlap.fold);

  const a = spring(0, { eps: 0.002 });
  const lay = (f, w) => {
    const pts = f.shape.map(w);
    f.face.setAttribute("d", poly(pts));
    f.fold.setAttribute("d", open([pts[Math.floor(pts.length / 2)], pts[0]]));
  };
  function draw() {
    const t = a.x;
    lay(far, wFar(lerp(66, 128, t)));
    lay(lefty, wLeft(lerp(72, 130, t)));
    lay(nearFlap, wNear(246));
    const [x, y] = P(W / 2, D / 2, lerp(ZLO, ZHI, t));
    head.setAttribute("d", poly(DROP.map(([u, v]) => [x + u, y + v])));
    place(eye, [x, y - PH]);
  }
  const B = register(stage, (dt) => { const m = stepS(a, dt); draw(); return m; });
  bag.add(B.unregister);

  const c0 = P(W / 2, D / 2, H);
  function aim(p) {
    const d = Math.hypot(p[0] - c0[0], p[1] - c0[1]);
    a.t = over ? clamp((R - d) / (R * 0.7), 0, 1) : 0;
    read.textContent = over ? `flaps ${Math.round(a.t * 100)}` : "rest";
    B.wake();
  }
  bag.add(pointer(stage, { move: (p) => { over = true; aim(p); }, leave: () => { over = false; aim(c0); } }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { R = v; }, destroy: bag.dispose };
}

export default hairline({
  name: "parcel",
  means: "A carton with a map pin in it: the closer the pointer, the wider the flaps fall open and the higher the pin climbs.",
  rules: [1, 3, 5, 8],
  range: [90, 150, 230],
  tour: [[150, 170], [250, 130], [200, 90], null],
  mount,
});
