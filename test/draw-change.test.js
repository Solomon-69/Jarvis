// "Give him a hat" while Jarvis draws, and afterwards: which words are a wish for the picture, and that no wish gets lost.
import { test } from "node:test";
import assert from "node:assert/strict";
import { changeDrawing, drawingNow, laterChanges, stepsOf, sure, wantsChange } from "../src/drawing/change.js";
import { wantsDrawing } from "../src/drawing/words.js";
import { runDraw } from "../src/agent/native-tools/draw.js";
import { duringLong } from "../src/agent/long.js";

const WISHES = ["add a hat", "Give him a red hat", "make the sky darker", "remove the boat", "Make him smile", "turn it into night", "Draw a hat on him", "make it cooler", "undo that", "take that back", "I want more detail on the eyes",
  "write happy birthday at the top", "can you make the car blue?", "his jacket should be green", "put some snow in it", "give me more detail on the eyes", "open his mouth", "take the hat off", "move the moon to the left", "more flowers please", "the sky is too dark"];
const OTHER = ["turn the volume down", "what time is it", "open Maps", "stop", "go on", "play some music", "make the screen brighter", "set a timer for 5 minutes", "add milk to my shopping list", "draw a tiger", "no, draw a dog instead", "take a screenshot",
  "give me the weather", "show me my mail", "turn on dark mode", "put on some jazz", "let me see the news", "turn it off", "write a poem about dogs", "who painted this", "close it", "thank you", "how did you draw it"];

test("wishes for the picture are told from everything else", () => {
  for (const w of WISHES) assert.equal(wantsChange(w), true, w);
  for (const w of OTHER) assert.equal(wantsChange(w), false, w);
  assert.deepEqual(wantsDrawing("no, draw a dog instead"), { subject: "a dog", place: "full" });
  assert.equal(sure("add a hat"), "Sure, adding a hat.");
  assert.equal(sure("make the sky darker"), "Sure, making the sky darker.");
  assert.equal(sure("take that back"), "OK, I take that back.");
  assert.equal(stepsOf("no idea"), null);
  assert.deepEqual(stepsOf('Here: {"undo":true}'), { undo: true });
});

/** The drawing helper, as far as the words go. `fails`: how many changes it refuses. */
function helper({ fails = 0 } = {}) {
  const waiting = new Set(), told = [];
  let whole = false;
  const say = (e) => { for (const w of [...waiting]) if (w.for.has(e.event)) { waiting.delete(w); w.ok(e); } };
  const board = { closed: false, told, say, end: () => { whole = true; say({ event: "done" }); }, next: (...events) => new Promise((ok) => waiting.add({ for: new Set(events), ok })) };
  board.tell = (o) => { told.push(o); setTimeout(() => {
    if (o.view) say({ event: "view", pictures: ["a", "b"], width: 600, height: 400 });
    if (o.change || o.finer) { if (fails-- > 0) return say({ event: "unchanged", why: "no face found" }); say({ event: "changed", drawing: !whole }); if (whole) setTimeout(() => say({ event: "done" }), 5); }
  }, 1); };
  return board;
}
const thinker = (answer = '{"steps":[{"do":"svg","svg":"<svg/>"}]}') => ({ asked: [], async ask(words, record) { this.asked.push([words, record]); return typeof answer === "function" ? answer(words) : answer; } });

test("two wishes in a row while it draws are both carried out, in their order", async () => {
  const board = helper(), rt = { changer: thinker() }, it = { board, subject: "a man" };
  await Promise.all([changeDrawing(rt, it, "add a hat"), changeDrawing(rt, it, "make him smile")]);
  assert.deepEqual(rt.changer.asked.map(([w]) => w), ["add a hat", "make him smile"]);
  assert.match(rt.changer.asked[1][1], /Changed so far: add a hat/);
  assert.equal(board.told.filter((o) => o.change).length, 2);
  assert.ok(!it.paints);
});

test("a wish that can't be done meanwhile is kept and done after the last stroke", async () => {
  const board = helper({ fails: 1 }), rt = { changer: thinker() }, it = { board, subject: "a man" }, said = [];
  await changeDrawing(rt, it, "make him smile", { say: (s) => said.push(s) });
  assert.deepEqual(said, ["Let me finish the drawing, then I'll change it."]);
  board.end(); it.whole = true;
  await laterChanges(rt, it);
  assert.equal(it.did, true);
  assert.equal(it.later.length, 0);
});

const picture = { url: "https://x/p.jpg", title: "a man", from: "x" };
async function drawing(board, rt) {
  const run = runDraw({ subject: "a man" }, { rt, program: "p", open: () => board, find: async () => [{ ...picture, score: 1 }], get: async () => Buffer.from("x") });
  for (let i = 0; i < 50 && !rt.drawing; i++) { board.say({ event: "looked", scores: [1] }); board.say({ event: "letters", words: [] }); await new Promise((ok) => setTimeout(ok, 5)); }
  return run;
}

test("words during the drawing change it, are answered at once, and the task is over only when the wish is painted", async () => {
  const board = helper(), rt = { changer: thinker(), log() {} }, end = drawing(board, rt);
  while (!rt.drawing) await new Promise((ok) => setTimeout(ok, 5));
  const run = { id: "r", long: { name: "draw_picture" } }, events = [], runs = { active: run, rt, publish: (e) => events.push(e), live: { settle: () => { throw new Error("not the Mac's brightness"); } } };
  assert.deepEqual(await duringLong(runs, "Make it brighter", {}, { plan: () => null, aside: () => false }), { run });
  assert.equal(events[0].text, "Sure, making it brighter.");
  board.end();
  const r = await end;
  assert.match(r.text, /^ok: Here is your man\./);
  assert.equal(board.told.filter((o) => o.change).length, 1);
  assert.equal(drawingNow(rt).subject, "a man");
  // afterwards: only that part, and the task ends when it is painted
  const more = await runDraw({ change: "add a hat" }, { rt });
  assert.equal(more.text, "ok: Done.");
  assert.equal(board.told.filter((o) => o.change).length, 2);
  board.closed = true;
  assert.equal(drawingNow(rt), null);
});

test("opening an app while it draws leaves the drawing alone; a game would have paused", async () => {
  const { pauseLong } = await import("../src/agent/long.js"), stops = [];
  const of = (name) => { const run = { id: "r", long: { name }, closed: Promise.resolve() }; return { active: run, stop: () => stops.push(name), rt: {} }; };
  assert.equal(await pauseLong(of("draw_picture"), [{ name: "show_app", args: { app: "Maps" } }]), false);
  assert.equal(await pauseLong(of("race"), [{ name: "show_app", args: { app: "Maps" } }]), true);
  assert.equal(await pauseLong(of("draw_picture"), [{ name: "key", args: {} }]), true);
  assert.deepEqual(stops, ["race", "draw_picture"]);
});
