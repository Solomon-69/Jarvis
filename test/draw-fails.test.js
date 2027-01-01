// "Draw a tiger walking in the woods" ended as a goat made of shapes on another Mac (31 Dec 2026): a drawing that fails is told, never handed over.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { InstantBrain } from "../src/agent/instant-brain.js";
import { runDraw } from "../src/agent/native-tools/draw.js";
import { DrawingBoard } from "../src/drawing/board.js";
import { stockPhoto } from "../src/drawing/stock.js";
import { searchWords, wantsDrawing } from "../src/drawing/words.js";
import { DelegateTools } from "../src/agent/delegate-tools.js";
import { choose } from "../src/agent/native-tools/draw.js";
import { findPictures, isOf } from "../src/drawing/pictures.js";
import { mainThing } from "../src/drawing/words.js";

const SAID = { subject: "a tiger walking in the woods" }, PHOTO = { title: "Tiger", url: "u", width: 2000, height: 1500, score: 3, from: "x" };
const child = () => Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), unref() {} });
const setup = (onStart) => { const log = [], started = []; return { log, started, o: { rt: { log: (s) => log.push(s) }, program: "p", open: (p, a) => new DrawingBoard(p, a, { log: (l) => log.push(l), launch: () => { const c = child(); started.push(c); setImmediate(() => onStart(c)); return c; } }), find: async () => [PHOTO], get: async () => Buffer.from("x") } }; };

test("a failed picture is never handed to another planner", async () => {
  let asked = 0;
  const b = new InstantBrain({ rounds: [[{ name: "draw_picture", args: SAID }]], check: () => ({ ok: true, text: "" }) }, { next: () => { asked++; return { turn: () => ({ text: "goat" }) }; }, leave: () => { asked++; return true; } });
  await b.turn({ messages: [] });
  const r = await b.turn({ messages: [{ role: "tool", content: "error: the drawing program is missing in this copy of Jarvis" }] });
  assert.equal(r.text, "NOT DONE: the drawing program is missing in this copy of Jarvis."); assert.equal(asked, 0); assert.deepEqual(r.toolCalls, []);
});

test("a program that breaks down is started once more, then it is told and logged", async () => {
  const w = setup((c) => c.emit("exit", null, "SIGKILL")), r = await runDraw(SAID, w.o);
  assert.equal(w.started.length, 2); assert.match(r.text, /^error: the drawing program stopped by itself/); assert.ok(!("crashed" in r));
  assert.ok(w.log.some((l) => /drawing failed .*tiger/.test(l))); assert.ok(w.log.some((l) => /SIGKILL/.test(l)));
});

test("a window the user closed is not opened again", async () => {
  const w = setup((c) => c.emit("exit", 0, null)), r = await runDraw(SAID, w.o);
  assert.equal(w.started.length, 1); assert.match(r.text, /window was closed/);
});

test("the drawing page that cannot be reached is told in plain words", async () => {
  for (const why of ["offline", "board"]) {
    const w = setup((c) => c.stdin.on("data", (d) => { // what it was told: the small pictures first, then the one to draw
      c.stdout.write(`${JSON.stringify(/"look"/.test(d) ? { event: "looked", scores: [1] } : { event: "error", why })}\n`);
    })), r = await runDraw(SAID, w.o);
    assert.match(r.text, /^error: I can't reach the page I draw on/, why);
  }
});

test("no program, no internet and busy photo sites are told each in their own words", async () => {
  const w = setup(() => {}), NONE = { subject: "a clockwork dragon walking" }, none = (m) => async (_s, { failed }) => { failed.push(m, m); return []; };
  assert.match((await runDraw(SAID, { ...w.o, program: null })).text, /program is missing/);
  assert.match((await runDraw(NONE, { ...w.o, find: none("fetch failed") })).text, /can't reach the internet/);
  assert.match((await runDraw(NONE, { ...w.o, find: none("answer 429") })).text, /^error: I can't draw clockwork dragon walking well enough/);
  assert.match((await runDraw(NONE, { ...w.o, find: async () => [] })).text, /^error: I can't draw clockwork dragon walking well enough/);
});

test("the thing itself is found in the words, and an article is about the last word of its name", () => {
  for (const [s, t] of [["a tiger walking in the woods", "tiger"], ["a red fox in the snow", "red fox"], ["the Statue of Liberty at night", "statue liberty"], ["a king", "king"], ["a hot air balloon", "hot air balloon"], ["two dogs playing", "two dogs"]]) assert.equal(mainThing(s), t, s);
  assert.ok(isOf("Bengal tiger", "a tiger walking in the woods")); assert.ok(isOf("Eiffel Tower", "the Eiffel tower")); assert.ok(isOf("Jaguar (animal)", "a jaguar"));
  assert.ok(!isOf("Clouded tiger cat", "a tiger")); assert.ok(!isOf("Tiger Woods", "a tiger walking in the woods"));
});

test("a site that says when to come back is asked again; the one with few searches a day only when needed", async () => {
  const asked = [], page = (title) => ({ query: { pages: [{ title, index: 1, original: { source: "https://x/a.jpg", width: 1800, height: 1300 }, thumbnail: { source: "https://x/500px-a.jpg" } }] } });
  let first = true;
  const fetch = async (url) => { const h = new URL(url); asked.push(h.host); if (h.host === "en.wikipedia.org" && h.searchParams.get("prop") ?.startsWith("pageimages")) { if (first) { first = false; return { ok: false, status: 429, headers: new Headers({ "retry-after": "0" }) }; } return { ok: true, json: async () => page("Tiger") }; } return { ok: true, json: async () => ({}) }; };
  const r = await findPictures("a tiger", { fetch });
  assert.equal(r[0].title, "Tiger"); assert.ok(!asked.includes("api.openverse.org"));
});

test("a request for a picture is understood with the board's name misheard and stray words of another script", () => {
  for (const s of ["open Excel draw. איןsafari draw an image of a tiger", "open Excalidraw in Safari and draw an image of a tiger", "Open Excali draw. Draw a tiger.", "Excel a draw, paint a photo of a tiger", "Open Excelidraw and draw a photograph of a tiger"]) assert.equal(wantsDrawing(s)?.subject, "a tiger", s);
  for (const s of ["Open Excel and draw a tiger", "Open excel, draw a chart of the sales"]) assert.equal(wantsDrawing(s), null, s);
  assert.equal(wantsDrawing("draw a photo of a tiger in the woods").subject, "a tiger in the woods");
  assert.equal(searchWords("a tiger in the woods"), "tiger forest"); assert.equal(searchWords("Tiger Woods"), "tiger woods");
});

test("with every photo site busy a kept photo is drawn, and never one of something else", async () => {
  const r = await choose({}, "a tiger walking in the woods", { find: async (_s, { failed }) => { failed.push("answer 429"); return []; }, failed: [], get: async () => assert.fail("nothing is fetched") });
  assert.match(r.picture.from, /kept in Jarvis/); assert.ok(r.bytes.length > 50_000);
  assert.ok(stockPhoto("the Statue of Liberty at night")); assert.ok(stockPhoto("an old lighthouse"));
  for (const s of ["a sea lion", "a tiger lily", "Tiger Woods", "a teddy bear", "a tiger shark"]) assert.equal(stockPhoto(s), null, s);
});

test("when nobody can look at the photos only one that is called so is taken", async () => {
  const board = { next: () => Promise.resolve({}), tell() {} }, golf = { ...PHOTO, title: "Barack Obama meets Tiger Woods", url: "golf", score: 9 }, find = async () => [golf, PHOTO];
  const r = await choose(board, "a tiger in the forest", { find, get: async (p) => Buffer.from(p.url), stock: () => null });
  assert.equal(r.picture.url, "u");
  assert.equal(await choose(board, "a tiger in the forest", { find: async () => [golf], get: async () => Buffer.from("x"), stock: () => null }), null);
});

test("for a request for a picture no other board and no page with photos is opened", async () => {
  const t = Object.create(DelegateTools.prototype); Object.assign(t, { inbox: [], said: ["open Excalidraw in Safari and draw a tiger walking in the woods"] });
  for (const steps of [[{ open: "https://excalidraw.com" }], [{ open: "https://www.pexels.com/search/tiger/" }], [{ open: "https://www.google.com/search?q=tiger&udm=2" }]]) assert.match(JSON.stringify(await t.execute("act", { app: "Safari", steps })), /call draw_picture now/);
});
