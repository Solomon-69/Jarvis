// Work out of sight (29 Dec 2026): the words for it, that nothing comes to the front meanwhile, the answer's button, and how the windows come up afterwards.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hands, hands } from "../src/hands.js";
import { OutOfSight, unseenAsked } from "../src/agent/out-of-sight.js";
import { RunManager } from "../src/agent/runs.js";
import { showOpened } from "../src/agent/front.js";
import { Stage } from "../src/agent/stage.js";

const OUT = [
  "In the background, find three hotels in Lisbon and put them into a note.",
  "Jarvis, please work in the background and make a table of the planets.",
  "Make a note with a packing list in the background.",
  "Write a page about otters in the background and tell me when you're done.",
  "Make a table of the planets without showing me.",
  "Look up the opening hours of the zoo, don't show me.",
  "Write the letter to Ivo without me seeing it.",
  "Make the duty plan, but do not show me until it's finished.",
  "Find a recipe for bread out of my sight.",
  "Sort my downloads. I don't need to see it.",
  "Fais une note en arrière-plan.",
  "Haz una nota en segundo plano.",
  "Put last week's photos into a folder in the background",
  "Make a list of films without opening any windows.",
  "Do it behind the scenes: a note with the capitals of Europe.",
];
const SEEN = [
  "Change the background.", "Make the background blue.", "Set a new desktop background with mountains.",
  "Draw a house with trees in the background.", "Remove the person in the background.", "Remove the picture in the background.",
  "What is that song in the background?", "Play some jazz in the background.", "In the background of the slide put a sunset.",
  "Don't show me ads.", "Don't show me the weather, show me the news.", "Without showing me the answer, give me a riddle.",
  "Don't do it in the background.", "Open Notes and write a list.", "Show me what you did.", "Paint mountains in the background.", "Make a birthday card with balloons in the background.",
];

test("the words that ask for it, and those that do not", () => {
  assert.deepEqual(OUT.filter((s) => !unseenAsked(s)), [], "should count");
  assert.deepEqual(SEEN.filter((s) => unseenAsked(s)), [], "should not count");
});

const never = { setTimeout: () => ({}) };
function made({ left = {}, raise = async () => true, now = () => 1000 } = {}) {
  const log = [], h = new Hands();
  const stage = { clear: async (apps) => { log.push(["clear", ...apps]); }, bringPlace: async (p) => { log.push(["up", p.note ?? p.folder ?? p.app]); return raise(p); } };
  const tidy = { pair: async (...apps) => { log.push(["pair", ...apps]); return { left }; } };
  return { s: new OutOfSight({ stage: () => stage, tidy: () => tidy, hands: h, now, timers: never }), h, log };
}

test("the stage keeps everything behind meanwhile and notes where the work is", async () => {
  const { s, h } = made(), raised = [];
  const stage = new Stage({}, { on: true, raise: async (a) => { raised.push(a); return true; }, hands: h, run: (_c, _a, _o, cb) => { raised.push("run"); cb(null); } });
  h.fresh(); assert.equal(await stage.bring(false), true, "in front as always");
  s.begin("In the background, make a note about otters."); s.takes({ id: "r" });
  assert.equal(await stage.bring(true), false, "even when the agent asks for the front");
  assert.deepEqual(stage.web("Safari"), {});
  stage.is("Safari"); await stage.enter("TextEdit"); stage.show("new_note", {}, { text: "ok", id: "n1" }); await stage.last;
  assert.deepEqual(raised, []);
  assert.equal(s.front("r"), "Notes");
  assert.equal(s.ended("r", true), true);
  assert.deepEqual(s.last.places, [{ app: "Safari" }, { app: "TextEdit" }, { app: "Notes", note: "n1" }]);
});

test("an app that is only opened stays behind as well", async () => {
  let raised = 0;
  const run = { said: ["Open Notes in the background"], verifier: { launched: "Notes" }, rt: { run: (fn) => fn(), engine: { x: { raise: async () => { raised++; return true; } } } } };
  try { hands.unseen = { worked() {} }; assert.equal(await showOpened(run), null); assert.equal(raised, 0); } finally { hands.fresh(); }
  assert.equal(await showOpened(run), "Notes");
});

test("shown afterwards: the last two apps beside each other, one alone over the screen", async () => {
  const { s, h, log } = made();
  s.begin("In the background, copy the table into a page."); s.takes({ id: "r" });
  for (const app of ["Safari", "Numbers", "Pages"]) h.unseen.worked({ app });
  s.ended("r", true); s.seen(s.task);
  assert.equal(h.apart, false, "the next request is seen again");
  assert.ok(s.asks("Show me what you did.")); assert.ok(s.asks("Yes, show me."));
  assert.deepEqual(await s.show(), { ok: true, text: "Here it is, in Numbers and Pages." });
  assert.deepEqual(log, [["clear", "Numbers", "Pages"], ["up", "Numbers"], ["up", "Pages"], ["pair", "Numbers", "Pages"]]);
  assert.ok(s.asks("show me what you've done")); assert.ok(!s.asks("Show me"), "shown already: something else is meant");
});

test("a browser whose pages were only read is no place of the result; a closed window is told", async () => {
  const { s, h, log } = made({ left: { Notes: "none" } });
  s.begin("Look up the zoo's hours and note them, don't show me."); s.takes({ id: "r" });
  h.unseen.worked({ app: "Safari" }); h.unseen.worked({ app: "Notes", note: "n" }); s.ended("r", true); s.closedPages("r");
  assert.deepEqual(await s.show(), { ok: false, text: "Notes has no window open any more." });
  assert.deepEqual(log, [["clear", "Notes"], ["up", "n"], ["pair", "Notes"]]);
});

test("nothing to show: no button, and the words go their usual way", () => {
  let at = 0; const { s, h } = made({ now: () => at });
  assert.equal(s.asks("show me what you did"), false);
  s.begin("In the background, tell me a joke."); s.takes({ id: "r" });
  assert.equal(s.ended("r", true), false); assert.equal(s.asks("show me what you did"), false);
  s.begin("In the background, make a note."); s.takes({ id: "q" }); h.unseen.worked({ app: "Notes" });
  assert.equal(s.ended("q", false), false, "a failure gets no button"); assert.ok(s.asks("show me what you did"), "but can be looked at");
  at = 3_600_000; assert.equal(s.asks("show me what you did"), false, "too long ago");
});

test("a sentence heard further keeps what was done of it; another one is seen again", () => {
  const { s, h } = made();
  s.begin("In the background, open Safari"); h.unseen.worked({ app: "Safari" }); s.takes({ id: "r" });
  h.fresh(); assert.ok(s.begin("In the background, open Safari and look up otters.")); s.takes({ id: "other" });
  assert.equal(s.task.run, "r"); assert.equal(s.task.places.length, 1);
  assert.equal(s.begin("Open Mail"), false); assert.equal(h.unseen, null);
});

test("through the command bar: the note for the agent, no pointer, the code of the answer, and the button's words", async () => {
  const was = process.env.OPENSKYDIVE_INSTANT; process.env.OPENSKYDIVE_INSTANT = "1";
  const alive = setInterval(() => {}, 1000);
  try {
    const provider = { name: "local", baseUrl: "http://127.0.0.1:1/v1", model: "m" };
    const rt = { cfg: { provider, providers: [provider], agent: { live: false, front: false }, logDir: mkdtempSync(join(tmpdir(), "osd-")) }, engine: { x: {} }, log() {}, call: async () => ({ content: [{ type: "text", text: "ok" }] }) };
    const runs = new RunManager(rt), sent = [], ev = [];
    runs.channel.bridges.push({ id: 1, client: "claude-code/test", write: (m) => sent.push(m) });
    runs.subscribe((e) => ev.push(e));
    const { s, h, log } = made(); rt.sight = s; s.hands = hands; void h;
    const run = runs.start("In the background, write a poem about otters into a page.");
    await new Promise((r) => setTimeout(r, 20));
    assert.match(sent[0].text, /out of sight/); assert.equal(hands.apart, true);
    hands.unseen.worked({ app: "Pages" });
    run.emit({ type: "step", app: "Pages", action: "click", point: [5, 6], x: 5, y: 6, agent: "Claude" });
    const step = ev.find((e) => e.type === "step"); assert.equal(step.point, undefined); assert.equal(step.x, undefined); assert.equal(step.app, "Pages");
    run.finish(true, "The poem is written.");
    assert.equal(ev.find((e) => e.type === "final").code, "show_me");
    await run.closed;
    const shown = runs.steer(run.id, "show me what you did"); await shown.closed;
    assert.equal(hands.apart, false); assert.deepEqual(log.at(-1), ["pair", "Pages"]);
    const last = ev.findLast((e) => e.type === "final"); assert.equal(last.text, "Here it is, in Pages."); assert.equal(last.code, undefined);
    const next = runs.start("Write a poem about seals into a page."); await new Promise((r) => setTimeout(r, 20));
    assert.doesNotMatch(sent.at(-1).text, /out of sight/); next.finish(true, "Done."); assert.equal(ev.findLast((e) => e.type === "final").code, undefined);
    await next.closed;
  } finally { clearInterval(alive); hands.fresh(); if (was === undefined) delete process.env.OPENSKYDIVE_INSTANT; else process.env.OPENSKYDIVE_INSTANT = was; }
});
