// The whiteboard in Safari (Solomon, 1 Jan 2027): one tab, one whiteboard, every drawing in its own place, and the picture stays where it is when it is finished.
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { readLayout } from "../src/executor/layout.js";
import { DrawingBoard } from "../src/drawing/board.js";
import { runDraw } from "../src/agent/native-tools/draw.js";
import { Live } from "../src/drawing/live.js";
import { gistOf, onScreen, rolled, zoomed } from "../src/drawing/sheet.js";
import { Sheet, boxOf, seenTab, showTab, tooFull } from "../src/drawing/tab.js";

const WIN = { x: 0, y: 33, w: 1470, h: 886 };
const line = (id, x, y) => ({ id, type: "freedraw", x, y, width: 10, height: 20, points: [[0, 0], [10, 20]] });
const picture = (n = 6) => [{ id: "g", type: "rectangle", x: 100, y: 200, width: 1160, height: 768 }, ...Array.from({ length: n }, (_, i) => line(`s${i}`, 120 + i * 60, 220 + i * 50))];

/** excalidraw.com in a tab, as far as Jarvis can touch it: keys, wheel, clipboard. Its sums were checked against the real page on 1 Jan 2027. */
function page({ elements = [], front = () => "com.apple.Safari", view = { sx: 0, sy: 0, k: 1 } } = {}) {
  const p = { elements, view, chosen: [], tool: "hand", pastes: 0, removed: [], at: { X: 0, Y: 0 } };
  const text = (list) => JSON.stringify({ type: "excalidraw/clipboard", elements: list });
  const paste = (list) => {
    const m = boxOf(list), dx = p.at.X / p.view.k - p.view.sx - m.x, dy = p.at.Y / p.view.k - p.view.sy - m.y;
    p.chosen = list.map((e) => ({ ...e, id: `${e.id}-${++p.pastes}`, x: e.x + dx, y: e.y + dy })); p.elements.push(...p.chosen);
  };
  const copy = () => (p.chosen.length ? gistOf(text(p.chosen)) : null);
  const keys = { pen: () => (p.tool = "pen"), hand: () => (p.tool = "hand"), all: () => (p.chosen = [...p.elements]), out: () => (p.chosen = []),
    remove: () => { p.removed.push(...p.chosen); p.elements = p.elements.filter((e) => !p.chosen.includes(e)); p.chosen = []; } };
  p.post = async ({ steps = [], screen }) => {
    if (screen) return "[0,33,1470,919]";
    const out = [];
    for (const [what, a, b, c] of steps) {
      if (front() !== "com.apple.Safari") throw new Error(`front-lost:${front()}:`);
      if (what === "key") keys[a]();
      else if (what === "to") p.at = { X: a, Y: b };
      else if (what === "turn") p.view = c ? zoomed(p.view, b, p.at) : rolled(p.view, a, b);
      else if (what === "probe") {
        p.at = { X: a, Y: b }; paste([{ id: c, type: "rectangle", x: 0, y: 0, width: 1, height: 1, customData: { jarvis: { probe: c } } }]);
        const g = copy().probes[0]; keys.remove(); out.push({ X: a, Y: b, x: g.x, y: g.y });
      } else if (what === "copy") out.push(copy());
      else if (what === "paste") { paste(JSON.parse(readFileSync(a, "utf8")).elements); p.onPaste?.(); }
    }
    return JSON.stringify(out);
  };
  return p;
}
const sheetOn = (p, more = {}) => new Sheet({ post: p.post, layout: () => readLayout("British"), wait: async () => {}, show: async () => ({ win: WIN, opened: false }), seen: async () => WIN, script: async () => "Excalidraw", ...more });

/** A board out of sight that paints `parts`, and tells what it was told. */
function hidden(parts = picture(), { size = { w: 1160, h: 768 } } = {}) {
  const told = [], child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), unref() {} });
  const say = (e) => child.stdout.write(`${JSON.stringify(e)}\n`);
  child.stdin.on("data", (d) => { for (const l of String(d).split("\n").filter(Boolean)) {
    const a = JSON.parse(l); told.push(a);
    if (a.look) say({ event: "looked", scores: [2, 1] });
    if (a.picture) say({ event: "size", ...size });
    if (a.place && !told.some((t) => t.done)) { told.push({ done: true }); say({ event: "first" }); say({ event: "done" }); }
    if (Number.isInteger(a.parts)) say({ event: "parts", from: a.parts, parts: JSON.stringify(parts.slice(a.parts)) });
    if (a.close) { child.stdout.end(); child.emit("exit", 0); }
  } });
  return { told, say, child, board: () => new DrawingBoard("x", [], { launch: () => child }) };
}

test("the tab is found by its page; a new one is opened only when there is none", async () => {
  let asked = "";
  assert.deepEqual(await showTab({ script: async (s) => { asked = s; return "old, 0, 33, 1470, 919"; } }), { win: WIN, opened: false });
  assert.ok(asked.indexOf('URL contains "excalidraw.com"') < asked.indexOf("make new tab"), "it looks for the open one first");
  assert.match(asked, /return \{"old", bounds of w\}/);
  assert.deepEqual(await showTab({ script: async () => "new, 0, 33, 1470, 919" }), { win: WIN, opened: true });
  assert.equal(await showTab({ script: async () => "" }), null);
  assert.equal(await seenTab({ script: async () => "" }), null);
  assert.equal(await seenTab({ script: async () => { throw new Error("not allowed"); } }), null);
  assert.deepEqual(await seenTab({ script: async () => "0, 33, 1470, 919" }), WIN);
  assert.equal(tooFull(1_700_000), false); assert.equal(tooFull(5_700_000), true);
});

test("the finished drawing lies exactly where it was painted: no slip, no other size", async () => {
  const p = page({ view: { sx: 300, sy: -120, k: 0.55 } }), h = hidden(), board = h.board(), sheet = sheetOn(p), live = new Live({ sheet, board, watch: 1e6 });
  assert.equal(await live.ready(), true);
  const begun = live.begin(); board.tell({ picture: "x" }); await begun;
  const shown = h.told.find((t) => t.place).place;
  await live.settle();
  const ground = p.elements.find((e) => e.customData?.jarvis?.id), { X, Y } = onScreen(p.view, ground);
  assert.ok(Math.abs(X - shown.x) < 0.75 && Math.abs(Y - shown.y) < 0.75, `${X},${Y} against ${shown.x},${shown.y}`);
  assert.ok(Math.abs(p.view.k - shown.zoom) < 1e-9); assert.equal(ground.width, 1160);
  assert.equal(p.elements.length, 7); assert.equal(p.tool, "hand", "the user can take every part at once");
  const last = h.told.filter((t) => t.place || "cover" in t || "parts" in t).map((t) => Object.keys(t)[0]);
  assert.equal(last.at(-1), "cover", "the sheet goes away after the page has the drawing"); assert.equal(h.told.at(-1).cover, false);
  const before = p.view; await live.all(); assert.deepEqual(p.view, before, "a single drawing is not moved afterwards");
  assert.ok(p.removed.every((e) => e.customData?.jarvis?.probe), "only Jarvis's own marks were ever taken away");
});

/** "Draw …" in the whole: a fake photo, a fake hidden board, the page above. */
const world = (p, rt, boards, more = {}) => ({ rt, program: "x", folder: "/kept", sheet: () => sheetOn(p, more.sheet), open: (_, args) => { const h = hidden(); h.args = args; boards.push(h); return h.board(); },
  find: async () => [{ title: "One", url: "1", score: 3, from: "Openverse" }], get: async (q) => Buffer.from(`photo ${q.url}`) });

test("four drawings: one whiteboard, each beside the others, level and with the same space; what lay there is untouched", async () => {
  const mine = [line("letter", -900, -300)], p = page({ elements: [...mine] }), rt = {}, boards = [];
  let opened = 0; const show = async () => ({ win: WIN, opened: opened++ === 0 });
  for (const subject of ["a tiger", "a lighthouse", "a teapot", "a castle"]) assert.match((await runDraw({ subject }, { ...world(p, rt, boards, { sheet: { show } }) })).text, /^ok/);
  assert.equal(boards.length, 4); assert.ok(boards.every((b) => b.args.includes("--hidden") && b.args.includes("--sheet")), "no window of its own");
  const d = gistOf(JSON.stringify({ type: "excalidraw/clipboard", elements: p.elements })).drawings;
  assert.equal(d.length, 4); assert.equal(p.elements[0], mine[0]);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 3, `${a} and ${b}`);
  near(d[1].y, d[0].y); near(d[3].y, d[2].y); near(d[2].x, d[0].x); near(d[1].x - d[0].x - d[0].w, 80); near(d[2].y - d[0].y - d[0].h, 80);
  for (const q of d) { const a = onScreen(p.view, q), b = onScreen(p.view, { x: q.x + q.w, y: q.y + q.h }); assert.ok(a.X > 0 && a.Y > 100 && b.X < 1470 && b.Y < 919, "all of them are seen at the end"); }
  assert.ok(boards.slice(0, 3).every((b) => b.told.some((t) => t.close)), "only the newest hidden board is kept");
});

test("something else comes to the front at the end: it waits, and the drawing comes in once only", async () => {
  let front = "com.apple.Safari"; const p = page({ front: () => front }), h = hidden(), board = h.board();
  const live = new Live({ sheet: sheetOn(p, { seen: async () => { front = "com.apple.Safari"; return WIN; } }), board, watch: 1e6 });
  await live.ready(); const begun = live.begin(); board.tell({ picture: "x" }); await begun;
  p.onPaste = () => { front = "com.apple.mail"; p.onPaste = null; };
  await live.settle();
  assert.equal(p.elements.length, 7);
});

test("the sheet is not seen over another app or another tab, and comes back with the whiteboard", async () => {
  let win = WIN; const p = page(), h = hidden(), board = h.board(), live = new Live({ sheet: sheetOn(p, { seen: async () => win }), board, watch: 5 });
  const until = async (ok) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(ok()); };
  await live.ready(); const begun = live.begin(); board.tell({ picture: "x" }); await begun;
  win = null; await until(() => h.told.at(-1).cover === false);
  const places = h.told.filter((t) => t.place).length;
  win = { ...WIN, x: 40 }; await until(() => h.told.filter((t) => t.place).length > places);
  live.rest();
});

test("Safari can't be used: a window of Jarvis's own, and still no other app", async () => {
  const boards = [], rt = {}, p = page(), w = world(p, rt, boards, { sheet: { show: async () => null } });
  const open = (a, args) => { const h = hidden(); h.args = args; boards.push(h); if (!args.includes("--sheet")) h.child.stdin.on("data", (d) => { if (/"picture"/.test(d)) { h.say({ event: "first" }); h.say({ event: "done" }); } }); return h.board(); };
  assert.match((await runDraw({ subject: "a tiger" }, { ...w, open })).text, /^ok/);
  assert.ok(boards[0].told.some((t) => t.close)); assert.ok(!boards.at(-1).args.includes("--sheet")); assert.equal(p.elements.length, 0);
});

test("painting into a drawing again: only what is new goes over, and a drawing the user took away is not painted on", async () => {
  const parts = picture(), p = page(), h = hidden(parts), board = h.board(), live = new Live({ sheet: sheetOn(p), board, watch: 1e6 });
  await live.ready(); const begun = live.begin(); board.tell({ picture: "x" }); await begun; await live.settle();
  for (const e of p.elements) { e.x += 500; e.y -= 90; } // the user moved it
  assert.equal(await live.again(), null); parts.push(line("hat", 300, 240)); await live.settle();
  assert.equal(p.elements.length, 8);
  const ground = p.elements[0], hat = p.elements.at(-1);
  assert.ok(Math.abs(hat.x - ground.x - 200) < 2 && Math.abs(hat.y - ground.y - 40) < 2, "the hat sits where it belongs");
  p.elements.length = 0; assert.match(await live.again(), /not on the whiteboard any more/); live.rest();
});
