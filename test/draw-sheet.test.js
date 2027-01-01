// Where drawings go on the whiteboard in the user's tab, and how the view moves there.
import test from "node:test";
import assert from "node:assert/strict";
import { around, areaOf, gistOf, glide, onScreen, rolled, slotFor, viewFor, viewOf, zoomed } from "../src/drawing/sheet.js";

const apart = (a, b) => Math.max(a.x - b.x - b.w, b.x - a.x - a.w, a.y - b.y - b.h, b.y - a.y - a.h);
const lay = (n, size, other = null) => { const drawings = []; for (let i = 0; i < n; i++) drawings.push({ id: `${i}`, ...slotFor({ drawings, other }, size(i)) }); return drawings; };

test("four drawings stand in two level rows, with the same space between them", () => {
  const d = lay(4, () => ({ w: 1000, h: 700 }));
  assert.deepEqual(d.map(({ x, y }) => [x, y]), [[0, 0], [1080, 0], [0, 780], [1080, 780]]);
});

test("drawings of any shape never touch each other or what the user has there", () => {
  const other = { x: -300, y: 50, w: 420, h: 2000 };
  const d = lay(11, (i) => (i % 3 ? { w: 1160, h: 500 + 40 * i } : { w: 520, h: 768 }), other);
  for (const [i, a] of d.entries()) for (const b of [other, ...d.slice(0, i)]) assert.ok(apart(a, b) >= 79, `${JSON.stringify(a)} ${JSON.stringify(b)}`);
});

test("something the user put between the rows is gone round", () => {
  const drawings = lay(2, () => ({ w: 1000, h: 700 })), other = { x: 200, y: 760, w: 300, h: 300 };
  const s = slotFor({ drawings, other }, { w: 1000, h: 700 });
  assert.ok(apart(s, other) >= 79 && drawings.every((d) => apart(s, d) >= 79));
});

test("the copied text is read: drawings, what is the user's, and the marks", () => {
  const e = [
    { type: "rectangle", x: 0, y: 0, width: 100, height: 80, customData: { jarvis: { id: "a" } } },
    { type: "freedraw", x: 10, y: 10, width: 20, height: 5, points: [[0, 0], [20, -5]] },
    { type: "text", x: 400, y: 20, width: 50, height: 20 },
    { type: "rectangle", x: 7, y: 9, width: 1, height: 1, customData: { jarvis: { probe: "p" } } },
  ];
  const g = gistOf(JSON.stringify({ type: "excalidraw/clipboard", elements: e }));
  assert.deepEqual(g.drawings, [{ id: "a", x: 0, y: 0, w: 100, h: 80 }]);
  assert.deepEqual(g.other, { x: 400, y: 20, w: 50, h: 20 });
  assert.deepEqual(g.probes, [{ id: "p", x: 7.5, y: 9.5 }]);
  assert.equal(gistOf("hello"), null);
});

test("two marks give the view", () => {
  const v = { k: 0.83, sx: 312.5, sy: -40 }, mark = (X, Y) => ({ X, Y, x: X / v.k - v.sx, y: Y / v.k - v.sy }), got = viewOf(mark(500, 400), mark(800, 600));
  for (const n of ["k", "sx", "sy"]) assert.ok(Math.abs(got[n] - v[n]) < 1e-6);
});

test("the view glides: no step is a jump, and it ends where it should, never larger than wished", () => {
  const area = areaOf({ x: 0, y: 30, w: 1470, h: 890 }), at = { X: area.X + area.W / 2, Y: area.Y + area.H / 2 };
  for (const [from, box] of [[{ k: 1, sx: 0, sy: 0 }, { x: 0, y: 0, w: 1160, h: 768 }], [{ k: 0.4, sx: 900, sy: 500 }, { x: 1240, y: 850, w: 700, h: 768 }], [{ k: 2.37, sx: -50, sy: 80 }, { x: 0, y: 0, w: 2400, h: 1600 }], [{ k: 0.75, sx: 10, sy: 10 }, { x: 5000, y: 0, w: 1160, h: 700 }]]) {
    const to = viewFor(box, area), { turns, view } = glide(from, to, at);
    let v = from, most = 0;
    for (const [dx, dy, zoom] of turns) { most = Math.max(most, zoom ? 0 : Math.hypot(dx, dy)); v = zoom ? zoomed(v, dy, at) : rolled(v, dx, dy); }
    assert.deepEqual(v, view);
    assert.ok(view.k <= to.k + 1e-6 && view.k > to.k - 0.025, `${view.k} ${to.k}`);
    const c = onScreen(view, { x: box.x + box.w / 2, y: box.y + box.h / 2 });
    assert.ok(Math.abs(c.X - at.X) < 1 && Math.abs(c.Y - at.Y) < 1, JSON.stringify(c));
    assert.ok(most < 420, `a jump of ${most}`);
  }
});

test("a view that is right already is left alone", () => {
  const v = { k: 0.8, sx: 1, sy: 2 };
  assert.deepEqual(glide(v, { ...v, sx: 1.3 }, { X: 500, Y: 400 }).turns, []);
});

test("the box round all", () => assert.deepEqual(around([{ x: 0, y: 5, w: 10, h: 10 }, { x: 20, y: 0, w: 5, h: 5 }]), { x: 0, y: 0, w: 25, h: 15 }));
