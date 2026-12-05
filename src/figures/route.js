import HL from "./hl.js";

/* Figure source: .hoplite/artifacts/hairline/route.js, unchanged but for these imports and the export. */
const hairline = (figure) => figure;

/**
 * Route: a winding road across a plinth to a small house, a map pin riding it.
 * At rest the pin is part-way home, the road behind it drawn in the bright
 * stroke and the road ahead dashed. The pointer is projected onto the ground
 * and the pin follows the nearest point of the road, on a spring; reach the
 * end and the door goes bright too. The slider is the reach, in world units:
 * how far from the road the pointer still drags the pin.
 *
 * The pattern: scrub a parameter. A spring on one number (progress), a hit
 * test on the ground plane, which never moves, and a trail that grows behind.
 */
const {
  Cam, clamp, facing, fillet, fit, lerp, open, poly, proj, rings, rrect, seg,
  spring, stepS, unproj, disposer, flatDot, mk, place, pointer, put, prism, reflect, register, solid,
} = HL;

const CTRL = [[106, 78], [94, 68], [90, 50], [72, 44], [64, 30], [55, 26], [47, 26]];
const REST = 0.34, HALF = 6, PR = 11, PH = 27;

/** The road as 90 points, smoothed through the control points, with the unit normal at each. */
const ROAD = (() => {
  const c = [CTRL[0], ...CTRL, CTRL[CTRL.length - 1]], pts = [];
  for (let i = 1; i < c.length - 2; i++) for (let k = 0; k < 15; k++) {
    const t = k / 15, f = (j) => 0.5 * (2 * c[i][j] + (c[i + 1][j] - c[i - 1][j]) * t + (2 * c[i - 1][j] - 5 * c[i][j] + 4 * c[i + 1][j] - c[i + 2][j]) * t * t + (3 * c[i][j] - c[i - 1][j] - 3 * c[i + 1][j] + c[i + 2][j]) * t ** 3);
    pts.push([f(0), f(1)]);
  }
  pts.push(CTRL[CTRL.length - 1]);
  const acc = [0], nrm = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (i) acc.push(acc[i - 1] + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]));
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  });
  return { pts, nrm, acc: acc.map((v) => v / acc[acc.length - 1]) };
})();

/** The road's point at progress t, and the index just before it. */
function at(t) {
  const { pts, acc } = ROAD;
  let i = 0;
  while (i < pts.length - 2 && acc[i + 1] < t) i++;
  const f = (t - acc[i]) / (acc[i + 1] - acc[i]);
  return { i, p: [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f)] };
}

/** The progress of the road's nearest point to a ground point, and how far it is. */
function nearest([x, y]) {
  let best = 0, bd = Infinity;
  ROAD.pts.forEach(([px, py], i) => { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; } });
  return [ROAD.acc[best], bd];
}

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let R = value;

  const C = Cam(45, 0.5, 2.25);
  fit(C, [[-4, -4, -5], [114, 88, 0], [114, -4, 0], [-4, 88, 0], [23, 6, 32], [106, 78, 44]], 200, 166);
  const P = proj(C), front = facing(C);
  const g = mk("g", {}, svg);
  const [pr, pi] = rings(-4, -4, 114, 88, 8, 2);
  reflect(svg, g, P, front, pr, -5, 14);
  put(solid(g), prism(P, front, pr, pi, -5, 0));

  const edge = (s) => open(ROAD.pts.map(([x, y], i) => P(x + s * HALF * ROAD.nrm[i][0], y + s * HALF * ROAD.nrm[i][1], 0)));
  mk("path", { d: edge(1), class: "nf" }, g);
  mk("path", { d: edge(-1), class: "nf" }, g);
  const ahead = mk("path", { class: "nf sil dash" }, g), trail = mk("path", { class: "nf hi" }, g);

  // the house: walls, a gable facing the viewer, a roof, a door on the side the road arrives at
  const [wr, wi] = rings(6, 8, 40, 44, 3, 1.2);
  put(solid(g), prism(P, front, wr, wi, 0, 17));
  mk("path", { d: poly([P(4, 46, 17), P(42, 46, 17), P(23, 46, 32)]), class: "" }, g);
  mk("path", { d: poly([P(42, 46, 17), P(42, 6, 17), P(23, 6, 32), P(23, 46, 32)]), class: "sil" }, g);
  mk("path", { d: seg(P(32.5, 46, 24.5), P(32.5, 6, 24.5)), class: "lo" }, g);
  const door = mk("path", { d: poly(rrect(20, 0, 32, 13, 2.5, 5).map((q) => P(40, q.u, q.v))), class: "nf" }, g);

  const pin = mk("g", {}, g), foot = flatDot(pin, C, 1.6, "dot m");
  const body = mk("path", { class: "hi" }, pin), eye = mk("ellipse", { rx: 2.6, ry: 2.6, class: "hi" }, pin);
  const DROP = [[0, 0]];
  for (let k = 0; k <= 20; k++) { const b = (66 + (228 * k) / 20) * Math.PI / 180; DROP.push([PR * Math.sin(b), -PH + PR * Math.cos(b)]); }

  const sp = spring(REST, { eps: 0.0005 });
  function draw() {
    const t = clamp(sp.x, 0, 1), { i, p } = at(t), here = P(p[0], p[1], 0);
    const line = (a) => open(a.map(([x, y]) => P(x, y, 0)));
    trail.setAttribute("d", line([...ROAD.pts.slice(0, i + 1), p]));
    ahead.setAttribute("d", line([p, ...ROAD.pts.slice(i + 1)]));
    body.setAttribute("d", poly(DROP.map(([u, v]) => [here[0] + u, here[1] + v])));
    place(eye, [here[0], here[1] - PH]);
    place(foot, here);
    door.classList.toggle("hi", t > 0.97);
  }
  const B = register(stage, (dt) => { const m = stepS(sp, dt); draw(); return m; });
  bag.add(B.unregister);

  function aim(p) {
    const [t, d] = p ? nearest(unproj(C, p[0], p[1], 0)) : [REST, 0];
    const on = !!p && d < R;
    sp.t = on ? t : REST;
    read.textContent = on ? `${Math.round(t * 100)}%` : "rest";
    B.wake();
  }
  bag.add(pointer(stage, { move: aim, leave: () => aim(null) }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { R = v; }, destroy: bag.dispose };
}

export default hairline({
  name: "route",
  means: "A road winding to a small house with a map pin on it: the pin follows the pointer along the road, and the door lights at the end.",
  rules: [1, 5, 8, 9],
  range: [25, 45, 80],
  tour: [[300, 210], [250, 160], [150, 130], null],
  mount,
});
