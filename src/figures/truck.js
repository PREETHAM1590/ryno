import HL from "./hl.js";

/* Figure source: .hoplite/artifacts/hairline/truck.js, unchanged but for these imports and the export. */
const hairline = (figure) => figure;

/**
 * Truck: a small goods truck, cab to the left, three cartons on its flat bed,
 * parked with its tailgate up. Bring the pointer near and the tailgate drops
 * flat on its hinges, one tween, ready for loading; the bright mark moves from
 * the cab door's handle to the tailgate's edge. The slider is the reach, in
 * viewBox units.
 *
 * The pattern: one discrete choice. A tween, a distance test against a point
 * of the rest pose that never moves, and parts built from the features that
 * make them a truck: a cab with a sloped windscreen, a bed with boards, wheels.
 */
const {
  Cam, facing, fillet, fit, hull, open, poly, proj, rad, rings, rrect, seg,
  tdone, tset, tval, tween, disposer, mk, place, pointer, put, reflect, register, solid, prism, ringAt,
} = HL;

const L = 90, D = 44, Z0 = 7, Z1 = 14, CW = 28, BH = 10, WR = 8.5, TG = 11;
const CAB = fillet([[0, Z1], [CW, Z1], [CW, 50], [14, 50], [3, 33], [0, 27]], [2, 2, 5, 5, 5, 2]);
const WIN = fillet([[6, 32], [25.5, 32], [25.5, 46.5], [14.6, 46.5]], [1.6, 1.6, 3, 3]);
const BOX = [[34, 5, 24, 19, 0, 18], [38, 8, 16, 13, 18, 28], [34, 26, 18, 14, 0, 15]]; // x, y, width, depth, z from, z to, above the bed

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let R = value, over = false;

  const C = Cam(45, 0.5, 2.6);
  fit(C, [[0, 0, 0], [L + 12, D, 0], [L + 12, 0, 0], [0, D, 0], [0, 0, 52], [L, D, 40]], 200, 166);
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  const [dr, di] = rings(0, 0, L, D, 4, 1.4);
  reflect(svg, g, P, front, dr, Z0, 14);
  const wheel = (cx, y, r) => poly(Array.from({ length: 28 }, (_, k) => P(cx + r * Math.cos(rad(k * 12.857)), y, WR + r * Math.sin(rad(k * 12.857)))));
  const wheels = (y) => [14, L - 20].forEach((cx) => {
    mk("path", { d: wheel(cx, y, WR), class: "sil" }, g);
    mk("path", { d: wheel(cx, y, WR * 0.42), class: "nf lo" }, g);
    mk("path", { d: wheel(cx, y, WR * 0.14), class: "nf" }, g);
  });
  wheels(-0.5);
  put(solid(g), prism(P, front, dr, di, Z0, Z1));

  // the cab: the side profile pushed across the width, a sloped windscreen in it
  const prof = (pts, y) => pts.map(([x, z]) => P(x, y, z));
  mk("path", { d: poly(hull(prof(CAB, 1).concat(prof(CAB, D - 1)))), class: "sil" }, g);
  mk("path", { d: poly(prof(CAB, D - 1)), class: "nf lo" }, g);
  mk("path", { d: poly(prof(WIN, D - 1)), class: "nf" }, g);
  mk("path", { d: seg(P(14, D - 1, Z1 + 2), P(14, D - 1, 31)), class: "lo" }, g);

  // the bed, back to front: far board, headboard, cartons, near board
  const BOARD = fillet([[CW + 2, 0], [L - 1, 0], [L - 1, BH], [CW + 2, BH]], [1, 1, 2.5, 2.5]);
  mk("path", { d: poly(BOARD.map(([x, s]) => P(x, 1, Z1 + s))), class: "sil" }, g);
  mk("path", { d: poly(fillet([[1, Z1], [D - 1, Z1], [D - 1, Z1 + 24], [1, Z1 + 24]], [1, 1, 3, 3]).map(([y, z]) => P(CW + 2, y, z))), class: "sil" }, g);
  for (const [x, y, w, d, a, b] of BOX) {
    const [r, i] = rings(x, y, x + w, y + d, 2.4, 1);
    put(solid(g), prism(P, front, r, i, Z1 + a, Z1 + b));
  }
  wheels(D + 0.5);

  const door = mk("ellipse", { rx: 1.7, ry: 2.6, class: "dot" }, g);
  place(door, P(22, D - 1, 25));
  const drop = mk("path", { class: "sil" }, g), gate = mk("path", { class: "sil" }, g), lip = mk("path", { class: "nf lo" }, g);
  const GATE = fillet([[0, 0], [D - 2, 0], [D - 2, TG], [0, TG]], [1, 1, 2.5, 2.5]);
  const tw = tween(0);

  function draw(t) {
    const th = rad(90 * t), pt = ([y, s]) => P(L + s * Math.sin(th), y + 1, Z1 + s * Math.cos(th));
    const pts = GATE.map(pt);
    gate.setAttribute("d", poly(pts));
    drop.setAttribute("d", poly(BOARD.map(([x, s]) => P(x, D - 1 + s * Math.sin(th), Z1 + s * Math.cos(th)))));
    drop.classList.toggle("hi", t > 0.5);
    lip.setAttribute("d", open([pt([5, TG - 3.2]), pt([D - 7, TG - 3.2])]));
    gate.classList.toggle("hi", t > 0.5);
    door.classList.toggle("m", t > 0.5);
    door.classList.toggle("dot", t <= 0.5);
  }
  const B = register(stage, (_dt, now) => { draw(tval(tw, now)); return !tdone(tw, now); });
  bag.add(B.unregister);

  const c0 = P(L / 2, D / 2, Z1);
  function aim(p) {
    const on = !!p && Math.hypot(p[0] - c0[0], p[1] - c0[1]) < R;
    if (on === over) return;
    over = on;
    tset(tw, on ? 1 : 0, performance.now(), 0);
    read.textContent = on ? "loading" : "rest";
    B.wake();
  }
  bag.add(pointer(stage, { move: aim, leave: () => aim(null) }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { R = v; }, destroy: bag.dispose };
}

export default hairline({
  name: "truck",
  means: "A small goods truck with cartons on its bed: come near and its tailgate and side drop flat, ready to load.",
  rules: [1, 5, 8, 9],
  range: [60, 110, 170],
  tour: [[150, 190], [260, 220], [200, 120], null],
  mount,
});
