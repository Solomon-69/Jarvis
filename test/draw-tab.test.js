// "Draw it in my Excalidraw tab" (Solomon, 31 Dec 2026): the strokes of a board out of sight are laid into a tab of the user's own browser.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readLayout } from "../src/executor/layout.js";
import { boundsOf, boxOf, feedTab, fitTab, freeRoom, putParts, showTab, spot, tooFull } from "../src/drawing/tab.js";

const line = (id, x, y) => ({ id, type: "freedraw", x, y, points: [[0, 0], [10, 20]] });
const ground = { id: "g", type: "rectangle", x: 100, y: 200, width: 400, height: 300 };

test("a lot of strokes is laid where it belongs in the picture", () => {
  assert.deepEqual(boxOf([ground]), { x: 300, y: 350 });
  assert.deepEqual(boxOf([line("a", 0, 0), line("b", 90, 80)]), { x: 50, y: 50 });
  assert.deepEqual(spot([ground], { x: 300, y: 350 }, { x: 700, y: 500 }), { x: 700, y: 500 });
  assert.deepEqual(spot([line("a", 395, 490)], { x: 300, y: 350 }, { x: 700, y: 500 }), { x: 800, y: 650 });
  assert.deepEqual(spot([line("a", 395, 490)], { x: 300, y: 350 }, { x: 700, y: 500 }, 0.5), { x: 750, y: 575 });
});

test("the tab is found by its page, and no tab means no place", async () => {
  let asked = "";
  assert.deepEqual(await showTab({ script: async (s) => { asked = s; return "0, 25, 1470, 919"; } }), { x: 735, y: 518, wide: 1470 });
  assert.match(asked, /URL contains "excalidraw\.com"/);
  assert.equal(await showTab({ script: async () => "" }), null);
  assert.equal(await showTab({ script: async () => { throw new Error("not allowed"); } }), null);
});

test("a lot goes over as Excalidraw's own clipboard text, and another app in front stops it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "tab-")), posted = [];
  await putParts([ground], { x: 5, y: 6 }, { folder, layout: () => readLayout("British"), post: async (a) => { posted.push(a); } });
  assert.deepEqual(JSON.parse(readFileSync(join(folder, "parts.json"), "utf8")), { type: "excalidraw/clipboard", elements: [ground], files: {} });
  assert.equal(posted[0].app, "com.apple.Safari"); assert.equal(posted[0].x, 5); assert.equal(posted[0].v[1], 0x100000);
  await assert.rejects(putParts([ground], { x: 5, y: 6 }, { folder, layout: () => readLayout("British"), post: async () => { throw new Error("front-lost:Mail:"); } }), /another app \(Mail\) came to the front/);
  assert.equal(await fitTab("shift+1", { layout: () => readLayout("British"), post: async (a) => { posted.push(a); } }), true);
  assert.equal(posted.at(-1).keys[0][1], 0x20000);
  assert.equal(await fitTab("cmd+0", { layout: () => readLayout("British"), post: async () => { throw new Error("front-lost:Mail:"); } }), false);
});

/** A board that draws: every look finds more strokes, the newest still growing; then it is done. */
function drawing(steps) {
  let n = 0, done = null; const asked = [];
  const all = [ground, ...Array.from({ length: 9 }, (_, i) => line(`s${i}`, 100 + i * 40, 200 + i * 30))];
  return { asked, closed: false, tell(w) { asked.push(w.parts); n++; if (n === steps.length) done?.({ event: "done" }); },
    next(...ev) { if (ev.includes("done")) return new Promise((ok) => { done = ok; });
      const from = asked.at(-1); return Promise.resolve({ event: "parts", from, parts: JSON.stringify(all.slice(from, steps[Math.min(n, steps.length) - 1])) }); } };
}

test("every stroke reaches the tab once, the growing one only when it is finished", async () => {
  const board = drawing([3, 6, 10, 10]), lots = [];
  const r = await feedTab(board, { x: 700, y: 500 }, { wait: async () => {}, put: async (lot, at) => { lots.push({ ids: lot.map((p) => p.id), at }); } });
  assert.equal(r.strokes, 10);
  const ids = lots.flatMap((l) => l.ids);
  assert.deepEqual(ids, ["g", ...Array.from({ length: 9 }, (_, i) => `s${i}`)]);
  assert.deepEqual(lots[0].ids, ["g", "s0"]); // s1 was still growing
  assert.deepEqual(lots[0].at, spot([ground, line("s0", 100, 200)], { x: 300, y: 350 }, { x: 700, y: 500 }));
});

test("a stop, or a board that breaks, ends the laying with what went over", async () => {
  const stop = new AbortController(); stop.abort();
  assert.deepEqual(await feedTab(drawing([3]), { x: 1, y: 1 }, { signal: stop.signal, put: async () => {} }), { strokes: 0, stopped: true });
  const broken = { closed: false, tell() {}, next: (...ev) => (ev.includes("done") ? new Promise(() => {}) : Promise.resolve({ event: "closed", why: "it stopped by itself (9)" })) };
  assert.deepEqual(await feedTab(broken, { x: 1, y: 1 }, { put: async () => {} }), { strokes: 0, why: "it stopped by itself (9)" });
});

test("asked for the open tab with no board of its own: it draws out of sight and lays it into the browser tab", async () => {
  const { EventEmitter } = await import("node:events"), { PassThrough } = await import("node:stream");
  const { DrawingBoard } = await import("../src/drawing/board.js"), { runDraw } = await import("../src/agent/native-tools/draw.js");
  const told = [], opened = [], child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), unref() {} });
  const say = (e) => child.stdout.write(`${JSON.stringify(e)}\n`);
  child.stdin.on("data", (d) => { for (const l of String(d).split("\n").filter(Boolean)) { const a = JSON.parse(l); told.push(a); if (a.look) say({ event: "looked", scores: [2, 1] }); if (a.picture) { say({ event: "first" }); say({ event: "done", strokes: 4000 }); } } });
  const world = { program: "x", folder: "/kept", open: (p, args) => { opened.push(args); return new DrawingBoard(p, args, { launch: () => child }); },
    find: async () => [{ title: "One", url: "1", score: 3, from: "Openverse" }], get: async (p) => Buffer.from(`photo ${p.url}`) };
  let fed = null; const fitted = [], roomFor = []; const rt = {};
  const r = await runDraw({ subject: "a tiger", there: true }, { rt, ...world, tab: async () => ({ x: 700, y: 500, wide: 1400 }), room: async (w) => { roomFor.push(w); return null; }, feed: async (b, m) => { fed = m; return { strokes: 4000 }; }, fit: async (k) => { fitted.push(k); } });
  assert.match(r.text, /^ok/); assert.deepEqual(fed, { x: 700, y: 500, wide: 1400 }); assert.deepEqual(roomFor, [1400]); assert.deepEqual(fitted, [undefined]);
  assert.ok(opened[0].includes("--hidden")); assert.match(opened[0][opened[0].indexOf("--over") + 1], /^\d+,\d+$/, "the pointer is shown over the tab"); assert.ok(told.some((a) => a.close), "the hidden board is ended"); assert.equal(rt.drawn, null);
  assert.equal((rt.boards ?? []).length, 0, "it is no board to draw on again");
  const src = readFileSync(new URL("../src/agent/native-tools/draw.js", import.meta.url), "utf8"); assert.doesNotMatch(src, /Tell the user/, "the end of a drawing is spoken as it stands: no notes to the AI in it");
});

test("what is in the tab already is not drawn over: the view goes beside it, and an empty tab stays where it is", async () => {
  const text = (elements) => JSON.stringify({ type: "excalidraw/clipboard", elements });
  assert.deepEqual(boundsOf(text([ground, line("a", 900, 0)])), { width: 810, size: text([ground, line("a", 900, 0)]).length });
  assert.equal(boundsOf(text([])), null); assert.equal(boundsOf("a letter to Ann"), null); assert.equal(boundsOf(""), null);
  const go = async (there) => { const posted = []; const was = await freeRoom(1400, { layout: () => readLayout("British"), post: async (a) => { posted.push(a); return a.read ? JSON.stringify(there) : "ok"; } }); return { was, keys: posted.at(-1).keys }; };
  const none = await go(null), one = await go({ width: 1000 }), three = await go({ width: 4300 });
  assert.equal(none.was, null); assert.equal(none.keys.length, 1);
  assert.deepEqual(one.was, { width: 1000 }); assert.equal(one.keys.length, 2 + 1); assert.deepEqual(one.keys.at(-1), [121, 0x20000]);
  assert.equal(three.keys.length, 2 + 3);
  assert.equal(await freeRoom(1400, { layout: () => readLayout("British"), post: async () => { throw new Error("front-lost:Mail:"); } }), null);
  assert.equal(tooFull(1_700_000), false); assert.equal(tooFull(3_700_000), true);
});
