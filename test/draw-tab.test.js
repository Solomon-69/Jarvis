// The whiteboard in Safari (Solomon, 1 Jan 2027): one tab, one whiteboard, every drawing in its own place, and the picture stays where it is when it is finished.
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { PassThrough } from "node:stream";
import { readLayout } from "../src/executor/layout.js";
import { DrawingBoard } from "../src/drawing/board.js";
import { runDraw } from "../src/agent/native-tools/draw.js";
import { Live, shown as untilShown } from "../src/drawing/live.js";
import { gistOf, isFree, onScreen, rolled, zoomed } from "../src/drawing/sheet.js";
import { JXA, Sheet, boxOf, isBoard, seenTab, showTab, tooFull } from "../src/drawing/tab.js";

const WIN = { x: 0, y: 33, w: 1470, h: 886 };
const line = (id, x, y) => ({ id, type: "freedraw", x, y, width: 10, height: 20, points: [[0, 0], [10, 20]] });
const picture = (n = 6) => [{ id: "g", type: "rectangle", x: 100, y: 200, width: 1160, height: 768 }, ...Array.from({ length: n }, (_, i) => line(`s${i}`, 120 + i * 60, 220 + i * 50))];

/** excalidraw.com in a tab, as far as Jarvis can touch it: keys, wheel, clipboard. Its sums were checked against the real page on 1 Jan 2027. */
function page({ elements = [], front = () => "com.apple.Safari", view = { sx: 0, sy: 0, k: 1 } } = {}) {
  const p = { elements, view, chosen: [], tool: "hand", pastes: 0, slow: 0, removed: [], at: { X: 0, Y: 0 } };
  const text = (list) => JSON.stringify({ type: "excalidraw/clipboard", elements: list });
  const paste = (list) => {
    const m = boxOf(list), dx = p.at.X / p.view.k - p.view.sx - m.x, dy = p.at.Y / p.view.k - p.view.sy - m.y;
    p.chosen = list.map((e) => ({ ...e, id: `${e.id}-${++p.pastes}`, x: e.x + dx, y: e.y + dy })); p.elements.push(...p.chosen);
  };
  const copy = () => (p.slow-- > 0 ? null : p.chosen.length ? gistOf(text(p.chosen)) : null);
  const keys = { pen: () => (p.tool = "pen"), hand: () => (p.tool = "hand"), all: () => (p.chosen = [...p.elements]), out: () => (p.chosen = []), smaller: () => { const { k, sx, sy } = p.view, n = Math.max(0.1, Math.round((k - 0.1) * 1e6) / 1e6); p.view = { k: n, sx: sx + 735 / n - 735 / k, sy: sy + 476 / n - 476 / k }; p.smaller = (p.smaller ?? 0) + 1; }, full: () => { const { k, sx, sy } = p.view; p.fulls = (p.fulls ?? 0) + 1; p.view = { k: 1, sx: sx + p.at.X - p.at.X / k, sy: sy + p.at.Y - p.at.Y / k }; },
    remove: () => { p.removed.push(...p.chosen); p.elements = p.elements.filter((e) => !p.chosen.includes(e)); p.chosen = []; } };
  p.post = async ({ steps = [], screen, idle, pace }) => {
    if (idle) return String(p.idle ?? 60);
    if (screen) return "[0,33,1470,919]";
    const out = [];
    for (const [what, a, b, c, keep] of steps) {
      if (front() !== "com.apple.Safari") throw new Error(`front-lost:${front()}:`);
      if (what === "key") keys[a]();
      else if (what === "to") p.at = { X: a, Y: b };
      else if (what === "turn" && c && p.merges?.(pace)) p.view = (p.lost = !p.lost) ? p.view : zoomed(p.view, b, p.at); // two turns became one
      else if (what === "turn") p.view = p.odd?.(p.view) ? { ...p.view, k: p.view.k + 0.01 } : c ? zoomed(p.view, b, p.at) : rolled(p.view, a, b);
      else if (what === "probe") {
        p.at = { X: a, Y: b }; paste([{ id: c, type: "rectangle", x: 0, y: 0, width: 1, height: 1, customData: { jarvis: { probe: c } } }]);
        const g = copy().probes[0]; if (!keep) keys.remove(); out.push({ X: a, Y: b, x: g.x, y: g.y });
      } else if (what === "drop") { const g = copy(), sure = g?.count === b && [...g.probes, ...g.lots].some((m) => m.id === a); if (sure) keys.remove(); out.push(sure); }
      else if (what === "copy") out.push(copy());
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
    if (a.letters) say({ event: "letters", words: [] }); if (a.look) say({ event: "looked", scores: [2, 1] });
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
  let held = 0; sheet.wait = async (ms) => { if (h.told.at(-1).cover !== false) held = Math.max(held, ms); };
  await live.settle();
  assert.ok(held >= untilShown(live.held), "the sheet stays until Safari had time to show the drawing, or the picture blinks away"); assert.ok(untilShown(2450) > 1400 && untilShown(1e6) < 2000);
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

const lotOf = (p) => p.elements.find((e) => e.customData?.jarvis?.lot);
const placed = (p, live) => { const g = p.elements.find((e) => e.customData?.jarvis?.id); return Math.hypot(g.x - live.slot.x, g.y - live.slot.y); };
async function painting(p, more) {
  const h = hidden(), board = h.board(), sheet = sheetOn(p, more), live = new Live({ sheet, board, watch: 1e6 });
  await live.ready(); const begun = live.begin(); board.tell({ picture: "x" }); await begun;
  return { h, board, sheet, live };
}

test("a slow page is never taken for an empty whiteboard", async () => {
  const p = page({ elements: [line("own", 0, 0), line("own2", 40, 40)] }), sheet = sheetOn(p); await sheet.open();
  p.slow = 1; const g = await sheet.read();
  assert.equal(g.count, 2); assert.ok(g.other); assert.equal(g.probes.length, 0);
  sheet.post = async () => "[null]"; await assert.rejects(sheet.read(), /did not answer/);
  const e = page(), empty = sheetOn(e); await empty.open();
  assert.equal((await empty.read()).count, 0); assert.equal(e.elements.length, 0, "no mark is left behind");
});

test("the user clicks just as the drawing comes in: it is not laid there twice", async () => {
  const p = page(), { live } = await painting(p);
  p.onPaste = () => { p.chosen = []; };
  await live.settle(); assert.equal(p.elements.length, 7); assert.ok(lotOf(p));
});

test("the page swallows the paste: it is laid again; it never comes: that is said", async () => {
  const p = page(), { live } = await painting(p);
  p.onPaste = () => { p.elements = []; p.chosen = []; p.onPaste = null; };
  await live.settle(); assert.equal(p.elements.length, 7);
  const q = page(), two = await painting(q); q.onPaste = () => { q.elements = []; q.chosen = []; };
  await assert.rejects(two.live.settle(), /did not take the drawing/);
});

test("the user's hand moved the pointer just then: the drawing is taken away and laid in its place", async () => {
  const p = page(), { live } = await painting(p);
  p.onPaste = () => { for (const e of p.chosen) e.x += 90; p.onPaste = null; };
  await live.settle(); assert.equal(p.elements.length, 7); assert.ok(placed(p, live) < 1);
});

test("the user scrolls while it is painted: the sheet goes away and lies down again in the right place", async () => {
  const p = page(), h = hidden(), board = h.board(), live = new Live({ sheet: sheetOn(p), board, watch: 20 });
  const until = async (ok) => { for (let i = 0; i < 300 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(ok()); };
  await live.ready(); const begun = live.begin(); board.tell({ picture: "x" }); await begun;
  const places = h.told.filter((t) => t.place).length;
  p.view = rolled(p.view, 0, 120); h.say({ event: "touched" });
  await until(() => h.told.at(-1).cover === false);
  await until(() => h.told.filter((t) => t.place).length > places);
  const at = h.told.findLast((t) => t.place).place, due = onScreen(p.view, live.slot);
  assert.ok(Math.hypot(at.x - due.X, at.y - due.Y) < 1); live.rest();
});

test("the user put something on the place meanwhile: the drawing gets another one", async () => {
  const p = page(), { h, live } = await painting(p), was = { ...live.slot };
  p.elements.push({ id: "note", type: "rectangle", x: was.x + 100, y: was.y + 100, width: 300, height: 200 });
  h.say({ event: "touched" }); await new Promise((r) => setTimeout(r, 20));
  await live.settle();
  assert.equal(p.elements.length, 8); assert.ok(placed(p, live) < 1);
  assert.ok(isFree({ drawings: [], other: { x: was.x + 100, y: was.y + 100, w: 300, h: 200 } }, live.slot));
});

test("only a whiteboard of the user's own counts, never a shared room or a page that only names it", () => {
  for (const u of ["https://excalidraw.com", "https://excalidraw.com/", "https://excalidraw.com/?x=1"]) assert.ok(isBoard(u), u);
  for (const u of ["https://excalidraw.com/#room=a,b", "https://excalidraw.com/#json=a,b", "https://plus.excalidraw.com/", "https://google.com/search?q=excalidraw.com", "https://excalidraw.com.evil.org/", "", null]) assert.ok(!isBoard(u), String(u));
});

test("Jarvis comes forward again only when nobody is typing", async () => {
  const p = page(); let shown = 0, asked = 0;
  const sheet = sheetOn(p, { seen: async () => null, show: async () => { shown++; return { win: WIN, opened: false }; } }), now = Date.now; let t = now();
  sheet.wait = async (ms) => { t += ms; }; sheet.idle = async () => (++asked < 4 ? 0 : 5);
  Date.now = () => t; try { await sheet.back(); } finally { Date.now = now; }
  assert.equal(shown, 1); assert.equal(asked, 4);
});

/** The steps themselves, with a stand-in for the Mac: what is in front, which page, and the clipboard. */
function mac({ url = "https://excalidraw.com/", app = "com.apple.Safari", mine = "the user's own words", onKey = () => {} } = {}) {
  const m = { url, app, text: mine, count: 1, keys: [] };
  const str = (t) => ({ isNil: () => t === null, length: t?.length, substringToIndex: (n) => t.slice(0, n), text: t });
  const pb = { get changeCount() { return m.count; }, get clearContents() { m.count++; m.text = null; return 1; }, stringForType: () => str(m.text),
    get pasteboardItems() { const now = m.text; return { isNil: () => false, count: now === null ? 0 : 1, objectAtIndex: () => ({ types: { count: 1, objectAtIndex: () => "text" }, dataForType: () => ({ isNil: () => false, text: now }) }) }; },
    writeObjects: (list) => { m.text = list[0].text; } };
  const fresh = () => ({ setStringForType(t, k) { if (k === "text") this.text = t; }, setDataForType(d) { this.text = d.text; } });
  const $ = new Proxy(() => null, { get: (_, k) => ({ NSPasteboard: { generalPasteboard: pb }, NSPasteboardTypeString: "text", NSPasteboardItem: { alloc: { get init() { return fresh(); } } },
    NSArray: { arrayWithObject: (o) => [o] }, NSMutableArray: { get array() { const a = []; a.addObject = (o) => a.push(o); return a; } }, NSDate: {}, NSRunLoop: { currentRunLoop: { runModeBeforeDate() {} } },
    NSWorkspace: { sharedWorkspace: { frontmostApplication: { bundleIdentifier: m.app, localizedName: m.app } } }, NSString: { stringWithContentsOfFileEncodingError: () => str("big drawing") },
    CGEventCreateKeyboardEvent: (_s, code, down) => ({ code, down }), CGEventPost: (_t, e) => { if (e?.down) { m.keys.push(e.code); onKey(e.code, m); } } })[k] ?? (() => null) });
  const run = vm.runInNewContext(`${JXA};run`, { $, ObjC: { import() {}, unwrap: (v) => v?.text ?? v }, delay() {}, Application: () => ({ windows: [{ currentTab: { url: () => m.url } }] }) });
  m.run = (...steps) => JSON.parse(run([JSON.stringify({ app: "com.apple.Safari", pace: 0, steps, keys: { copy: ["copy"], paste: ["paste"], all: ["all"], out: ["out"], remove: ["remove"] } })]));
  return m;
}

test("the real steps: nothing is marked, brought or removed in another tab or app, and the user's clipboard comes back", () => {
  const ok = mac(); ok.run(["key", "out"], ["paste", "/x"]); assert.deepEqual(ok.keys, ["out", "paste"]); assert.equal(ok.text, "the user's own words");
  for (const [k, more] of [["another tab", { url: "https://mail.google.com/" }], ["com.apple.mail", { app: "com.apple.mail" }]]) for (const step of [["key", "all"], ["key", "remove"], ["paste", "/x"], ["copy", 1]]) {
    const m = mac(more); assert.throws(() => m.run(step), new RegExp(`front-lost:${k}:`)); assert.deepEqual(m.keys, []); assert.equal(m.text, "the user's own words");
  }
  const busy = mac({ onKey: (c, m) => { if (c === "paste") { m.count++; m.text = "copied meanwhile"; } } });
  busy.run(["paste", "/x"]); assert.equal(busy.text, "copied meanwhile", "what the user copied meanwhile stays");
});

test("the real steps: only what is exactly this lot is taken away", () => {
  const gives = (elements) => mac({ onKey: (c, m) => { if (c === "copy") { m.count++; m.text = JSON.stringify({ type: "excalidraw/clipboard", elements }); } } });
  const one = gives([{ ...line("a", 0, 0), customData: { jarvis: { lot: "L" } } }]); assert.deepEqual(one.run(["drop", "L", 1]), [true]); assert.deepEqual(one.keys, ["copy", "remove"]);
  const more = gives([{ ...line("a", 0, 0), customData: { jarvis: { lot: "L" } } }, line("users", 0, 0)]); assert.deepEqual(more.run(["drop", "L", 1]), [false]); assert.deepEqual(more.keys, ["copy"]);
});

// 1 January 2027: these scripts never compiled inside the resident worker, so every drawing went to a window of Jarvis's own. Here they are
// compiled the way the app does it, with their steps switched off.
test("the scripts for the tab compile in the worker that runs them (macOS)", { skip: process.platform !== "darwin" }, async () => {
  const { applescript } = await import("../src/osa/pool.js");
  const sent = [];
  await showTab({ script: async (s) => { sent.push(s); return ""; } });
  await seenTab({ script: async (s) => { sent.push(s); return ""; } });
  assert.equal(sent.length, 2);
  for (const s of sent) assert.equal(await applescript(s.replace(/^tell application "Safari"$/m, 'if false then\n$&') + "\nend if\nreturn 7"), "7");
});

// 1 January 2027: the first drawing was painted at 375 %, across the whole window, because the page did not follow the wheel above full size.
test("a page that is zoomed in goes to full size by its own key, and then to its place", async () => {
  const p = page({ view: { k: 1.33, sx: -312, sy: -312 } }), sheet = sheetOn(p); p.odd = (v) => v.k > 1.005;
  await sheet.open();
  const got = await sheet.go({ x: 0, y: 0, w: 1160, h: 768 });
  assert.equal(p.fulls, 1); assert.ok(got.k <= 1, `${got.k}`);
});
test("nothing is painted on a page that does not go to its place", async () => {
  const p = page({ view: { k: 0.9, sx: 900, sy: 900 } }), sheet = sheetOn(p); p.odd = () => true;
  await sheet.open();
  await assert.rejects(sheet.go({ x: 0, y: 0, w: 1160, h: 768 }), /did not go to its place/);
});
// 1 January 2027: with three drawings on it the page added the waiting turns of the wheel up into one, and the fourth drawing was never begun.
test("a full page that loses turns of the wheel still comes to its place: slower first, then by its own keys", async () => {
  const far = { x: 0, y: 0, w: 2400, h: 1616 };
  const busy = page({ elements: picture() }), one = sheetOn(busy); await one.open();
  busy.merges = (pace) => pace < 0.03;
  const a = await one.go(far);
  assert.ok(Math.abs((1200 + a.sx) * a.k - one.middle.X) < 3); assert.equal(busy.smaller, undefined);
  const worse = page({ elements: picture() }), two = sheetOn(worse); await two.open();
  worse.merges = () => true;
  const b = await two.go(far);
  assert.ok(worse.smaller > 0); assert.ok(Math.abs((1200 + b.sx) * b.k - two.middle.X) < 3); assert.ok(2400 * b.k <= two.area.W);
});
// 1 January 2027: a whiteboard full of drawings answered late, and Jarvis hung at "Drawing a teapot".
test("a busy page is asked again until it answers, and a helper that is stopped before its first stroke says so", async () => {
  const p = page(), sheet = sheetOn(p), look = sheet.look.bind(sheet); let asked = 0;
  await sheet.open(); sheet.now = null; sheet.look = async () => (++asked < 4 ? null : look());
  assert.ok((await sheet.go({ x: 0, y: 0, w: 1160, h: 768 })).k > 0); assert.ok(asked >= 4);
  const swift = readFileSync(new URL("../draw/Sources/JarvisDraw/main.swift", import.meta.url), "utf8"); // it answers on every way out: Jarvis waits for it
  assert.doesNotMatch(swift, /if stopped \{ return \}/);
});
