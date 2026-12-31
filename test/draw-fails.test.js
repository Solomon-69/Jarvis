// "Draw a tiger walking in the woods" ended as a goat made of shapes on another Mac (31 Dec 2026): a drawing that fails is told, never handed over.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { InstantBrain } from "../src/agent/instant-brain.js";
import { runDraw } from "../src/agent/native-tools/draw.js";
import { DrawingBoard } from "../src/drawing/board.js";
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

test("no program, no internet and busy photo sites are told each in their own words", async () => {
  const w = setup(() => {}), none = (m) => async (_s, { failed }) => { failed.push(m, m); return []; };
  assert.match((await runDraw(SAID, { ...w.o, program: null })).text, /program is missing/);
  assert.match((await runDraw(SAID, { ...w.o, find: none("fetch failed") })).text, /can't reach the internet/);
  assert.match((await runDraw(SAID, { ...w.o, find: none("answer 429") })).text, /too busy right now/);
  assert.match((await runDraw(SAID, { ...w.o, find: async () => [] })).text, /no good free photo of tiger walking/);
});

test("the thing itself is found in the words, and an article is about the last word of its name", () => {
  for (const [s, t] of [["a tiger walking in the woods", "tiger"], ["a red fox in the snow", "red fox"], ["the Statue of Liberty at night", "statue liberty"], ["a king", "king"], ["a hot air balloon", "hot air balloon"], ["two dogs playing", "two dogs"]]) assert.equal(mainThing(s), t, s);
  assert.ok(isOf("Bengal tiger", "a tiger walking in the woods")); assert.ok(isOf("Eiffel Tower", "the Eiffel tower")); assert.ok(isOf("Jaguar (animal)", "a jaguar"));
  assert.ok(!isOf("Clouded tiger cat", "a tiger")); assert.ok(!isOf("Tiger Woods", "a tiger walking in the woods"));
});

test("a site that says when to come back is asked again; the one with few searches a day only when needed", async () => {
  const asked = [], page = (title) => ({ query: { pages: [{ title, index: 1, original: { source: "https://x/a.jpg", width: 1800, height: 1300 }, thumbnail: { source: "https://x/500px-a.jpg" } }] } });
  let first = true;
  const fetch = async (url) => { const h = new URL(url); asked.push(h.host); if (h.host === "en.wikipedia.org" && h.searchParams.get("prop") === "pageimages") { if (first) { first = false; return { ok: false, status: 429, headers: new Headers({ "retry-after": "0" }) }; } return { ok: true, json: async () => page("Tiger") }; } return { ok: true, json: async () => ({}) }; };
  const r = await findPictures("a tiger", { fetch });
  assert.equal(r[0].title, "Tiger"); assert.ok(!asked.includes("api.openverse.org"));
});
