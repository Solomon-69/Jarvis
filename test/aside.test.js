// Questions are answered while a task works, changes go to it (src/agent/aside.js, src/channel/claude-talker.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lastPicture, askAhead, answerTo, halves, mayBeMeant, onlySays, record, sort, addsToIt } from "../src/agent/aside.js";
import { Talker, TALK_PROMPT } from "../src/channel/claude-talker.js";
import { instantPlan } from "../src/agent/instant.js";
import { AgentRun } from "../src/agent/loop.js";
import { DelegateRun } from "../src/agent/delegate.js";

test("a question, a change and what only a model can tell", () => {
  for (const q of ["How far are you?", "What's the capital of Peru?", "Oh, and which mountain are you looking at?", "Who wrote The Little Prince?", "Is it raining in Lyon?", "Do you know how high it is?", "Hey Jarvis, why is it blue?", "Could you tell me who painted it?"]) assert.equal(sort(q), "question", q);
  for (const c of ["Make it blue.", "Can you make it blue?", "Actually, leave Mont Blanc out.", "Skip Sochi, and do the ones in Turin instead.", "Could you put the year first?", "Add milk to it.", "Oh, and open the second one as well.", "Will you sort it by date?", "And do the Brooklyn Bridge too, please.", "Do it again."]) assert.equal(sort(c), "change", c);
  assert.equal(sort("Do the trains run on Sunday?"), "question");
  for (const u of ["Tell me your time when it's done.", "The blue one looked nicer.", "I don't have a cat any more."]) assert.notEqual(sort(u), "question", u);
});

test("a question and an order in one breath are told apart", () => {
  assert.deepEqual(halves("What's the difference between a viaduct and an aqueduct? And do the Brooklyn Bridge too, please."), { question: "What's the difference between a viaduct and an aqueduct?", rest: "And do the Brooklyn Bridge too, please." });
  assert.deepEqual(halves("Make it blue. How many cards are in a deck?"), { question: "How many cards are in a deck?", rest: "Make it blue." });
  const swapped = "Oh, hang on, they've swapped me, the Tuesday shift is now on Wednesday, so the exercises moved round too much.";
  assert.deepEqual(halves(`${swapped} How many shifts do I have next week?`), { question: "How many shifts do I have next week?", rest: swapped });
  const read = "She's already read Persuasion twice, so leave that one out and put Rebecca in instead.";
  assert.deepEqual(halves(`${read} How many of us are there in the club?`), { question: "How many of us are there in the club?", rest: read }); // 27 s late
  assert.equal(halves("My sister is coming over on Tuesday evening with the baby. Is she allowed to park here?"), null);
  for (const one of ["What's the capital of Peru?", "Make it blue. Then sort it.", "Can you make it blue? And move it up.", "Which one? The blue one.", "How high is it? And how old?"]) assert.equal(halves(one), null, one);
});

test("the talker is told what was asked, what was done and what is on the screen", () => {
  const run = { instruction: "tick the boxes", said: ["tick the boxes", "not the third one"], stats: { started: 1000 }, did: [{ app: "Safari", steps: [{ click: "One" }, { click: "Two" }] }], latest: new Map([["Safari", "0 standard window Form, ID: _NS:34\n\t1 check box Description: One, Value: 1\n"]]) };
  const r = record(run, { now: 31000, before: [{ instruction: "open the form", answer: "It is open." }] });
  for (const has of ["running for 30 s and not finished", "“tick the boxes” Then: “not the third one”", 'Safari: {"click":"Two"}', "One", "open the form"]) assert.ok(r.includes(has), has);
  assert.ok(record({ instruction: "x" }).includes("No step was carried out yet."));
});

test("a sum needs no turn on the screen, opening something does", () => {
  assert.equal(onlySays(instantPlan("What's 18 percent of 250?")), true);
  assert.equal(onlySays(instantPlan("open Safari")), false);
  assert.equal(onlySays(null), false);
});

test("what the talker calls work goes to the task; what it answers does not", async () => {
  const run = { id: "r", instruction: "x" }, said = [];
  const runs = (a) => ({ talker: { ask: async (w) => (said.push(w), a) }, memory: { load: () => [] } });
  assert.equal(await answerTo(runs("Lima."), run, "What's the capital of Peru?"), "Lima.");
  assert.equal(await answerTo(runs("WORK"), run, "Is there anything on Wednesday afternoon?"), null);
  assert.equal(await answerTo(runs("NOTHING"), run, "Are you coming to dinner, Paul?"), "");
  assert.equal(await answerTo(runs(null), run, "How far are you?"), null);
  assert.equal(await answerTo(runs("Blue it is."), run, "Make it blue."), null);
  assert.ok(!said.includes("Make it blue."));
});

test("words during a task that no rule takes as meant for Jarvis are judged by the one who knows the task", async () => {
  const run = { id: "r", instruction: "fill in the camp form" }, asked = [], words = "His friend Sam isn't coming after all, so clear that one, and he wants the bottom bunk now.";
  const runs = (a) => ({ talker: { ask: async (w) => (asked.push(w), a) }, memory: { load: () => [] } });
  const at = async (answer) => { const r = runs(answer); assert.equal(mayBeMeant(r, run, words), true); return answerTo(r, run, words); };
  assert.equal(await at("WORK"), null);
  assert.equal(await at("NOTHING"), "");
  assert.equal(await at(null), "", "no answer: words nobody took as meant are left out");
  assert.match(asked[0], /everybody in the room/);
  const swap = "Swap the sink and the cooker, please, and make the fridge light blue.", r = runs("NOTHING");
  assert.deepEqual([mayBeMeant(r, run, swap), await answerTo(r, run, swap), asked.length], [true, null, 3], "an order goes to the task without asking");
  for (const [r, w] of [[run, "Bye, love you, see you later."], [run, "oh dear"], [{ ...run, result: {} }, words], [null, words]]) assert.equal(mayBeMeant(runs("WORK"), r, w), false, w);
  assert.equal(mayBeMeant({ ...runs("WORK"), room: { some: true } }, run, words), false, "others are talking");
});

function fake() {
  const kids = [];
  const run = (bin, args) => { const c = Object.assign(new EventEmitter(), { args, stdin: new PassThrough(), stdout: new PassThrough(), got: [] }); c.stdin.on("data", (d) => c.got.push(JSON.parse(d).message.content)); c.kill = () => { c.killed = true; }; kids.push(c); return c; };
  return { kids, run };
}
const talker = (f, more = {}) => new Talker({ bin: () => "/x/claude", env: () => ({}), dir: mkdtempSync(join(tmpdir(), "talk-")), model: () => "sonnet", run: f.run, ...more });
const result = (c, text) => c.stdout.write(`${JSON.stringify({ type: "result", result: text })}\n`);
const tick = () => new Promise((ok) => setTimeout(ok, 5));

test("one session without tools answers one question after the other", async () => {
  const f = fake(), t = talker(f); t.warm();
  const a = t.ask("one?", "R1"), b = t.ask("two?", "R2"); await tick();
  const [c] = f.kids;
  assert.equal(f.kids.length, 1); assert.equal(c.got.length, 1); assert.match(c.got[0], /<record>\nR1\n<\/record>\nThe user says: one\?/);
  assert.equal(c.args[c.args.indexOf("--tools") + 1], ""); assert.ok(c.args.includes(TALK_PROMPT)); assert.ok(!c.args.includes("--mcp-config"));
  result(c, "1."); assert.equal(await a, "1."); await tick(); result(c, "2."); assert.equal(await b, "2."); t.stop(); assert.ok(c.killed);
});

test("an answer that does not come is not waited for, and a session that dies answers nothing", async () => {
  const f = fake(), late = []; const t = talker(f, { timers: { setTimeout: (fn, ms) => { if (ms === 12000) late.push(fn); return { unref() {} }; }, clearTimeout() {} } });
  const a = t.ask("one?", ""); await tick(); late[0](); assert.equal(await a, null); assert.ok(f.kids[0].killed);
  const b = t.ask("two?", ""); await tick(); f.kids[1].emit("exit", 1); assert.equal(await b, null);
});

test("a session that was replaced answers no more for the next one", async () => {
  const f = fake(), t = talker(f); const first = t.ask("why?", "r"); await tick(); result(f.kids[0], "Because."); await first;
  t.stop(); const next = t.ask("and how?", "r"); await tick(); const all = f.kids; all[0].emit("exit", 0); await tick(); result(all[1], "Like this.");
  assert.equal(await next, "Like this."); t.stop();
});

test("a question that sounds finished is asked ahead, once; the same words get that answer, others are asked anew", async () => {
  const asked = [], run = { said: ["x"], did: [], stats: { started: Date.now() } }, runs = { active: run, talker: { ask: async (w) => { asked.push(w); return `answer ${asked.length}`; } } };
  askAhead(runs, "what is the capital of Peru?"); askAhead(runs, "what is the capital of Peru?"); await tick();
  assert.deepEqual(asked, ["what is the capital of Peru?"]);
  assert.equal(await answerTo(runs, run, "What is the capital of Peru"), "answer 1"); assert.equal(asked.length, 1);
  askAhead(runs, "how high is it?"); await tick(); assert.equal(await answerTo(runs, run, "how high is it in feet?"), "answer 3");
  askAhead(runs, "make it blue please now"); await tick(); assert.equal(asked.length, 3);
});

test("words nobody is sure of may change the work, but are no leave to delete or send", () => {
  const runs = { talker: {}, room: {} }, run = { said: ["Sort my photos"], told: null };
  assert.equal(mayBeMeant(runs, run, "go ahead and delete them all"), true);
  assert.equal(runs.unsure, "go ahead and delete them all");
  for (const Kind of [AgentRun, DelegateRun]) {
    const it = { instruction: "Sort my photos", said: ["Sort my photos"], inbox: [], thread: null, status() {}, halt: () => true, emit() {}, ctl: { abort() {} } };
    Kind.prototype.steer.call(it, "go ahead and delete them all", undefined, { weak: true });
    assert.deepEqual([it.said, it.inbox.length], [["Sort my photos"], 1], Kind.name);
    Kind.prototype.steer.call(it, "delete them", undefined, {});
    assert.deepEqual(it.said, ["Sort my photos", "delete them"]);
  }
});

// 27 Dec 2026, s4: "Can I give them milk?" was taken for an order and answered 45 s later, at the end of the work.
test("what one may or can do is a question; what Jarvis shall do is an order", () => {
  for (const q of ["Can I give them milk?", "Could it snow in May?", "Will they need a visa?", "Should I bring a coat?"]) assert.equal(sort(q), "question", q);
  for (const c of ["Can you move the title up?", "Would you make it blue?"]) assert.equal(sort(c), "change", c);
  assert.equal(sort("Can we have it a bit bigger"), "unsure");
});

test("what the user said in the request before is kept whole for a question about it", () => {
  const long = "We let our little flat by the sea to holiday guests, and they keep ringing me with the same questions. Can you write them a guide in Pages, with these headings in this order: Welcome, Heating, Rubbish, Parking, Wifi, and Around the corner? The heating switch is by the front door, rubbish goes out on Tuesdays, and the wifi network is called Seagull.";
  const told = record({ instruction: "Take the parking part out.", stats: {} }, { before: [{ instruction: long, answer: "The guide is written." }] });
  assert.match(told, /rubbish goes out on Tuesdays/);
});

test("words without an order, said soon after a task, are judged by the one who talks", async () => {
  const asked = [], runs = { talkedAt: Date.now(), talker: { ask: async (w, r) => { asked.push([w, r]); return /practice/.test(w) ? "WORK" : "NOTHING"; } } }, run = { instruction: "Plan my week", result: { text: "The mock test is on Saturday at ten." } };
  assert.equal(await addsToIt(runs, run, "And Dad says he'll take me out for a practice drive on Sunday at two."), true);
  assert.match(asked[0][1], /The last task, which is finished: “Plan my week”/);
  assert.match(asked[0][1], /The mock test is on Saturday/);
  assert.equal(await addsToIt(runs, run, "The weather is nicer than it was yesterday."), false);
  asked.length = 0;
  assert.equal(await addsToIt({ ...runs, talkedAt: Date.now() - 200_000 }, run, "And Dad wants a practice drive too."), false, "long ago");
  assert.equal(await addsToIt(runs, { instruction: "Plan my week" }, "And Dad wants a practice drive too."), false, "still at work: mayBeMeant");
  assert.equal(asked.length, 0);
});

test("the picture being drawn stays with the talker for as long as the drawing stands, a look at the screen does not", () => {
  const old = Date.now() - 600_000;
  assert.deepEqual(lastPicture({ drawn: { data: "p", mimeType: "image/jpeg", at: old } }), { data: "p", mimeType: "image/jpeg" });
  assert.deepEqual(lastPicture({ seen: new Map(), drawn: { data: "p", mimeType: "image/jpeg", at: old } }), { data: "p", mimeType: "image/jpeg" }); // a run that keeps other things under that name
  assert.deepEqual(lastPicture({ seen: { data: "s", mimeType: "image/png", at: Date.now() }, drawn: { data: "p", mimeType: "image/jpeg", at: old } }), { data: "s", mimeType: "image/png" });
  assert.equal(lastPicture({ seen: { data: "p", mimeType: "image/png", at: old } }), undefined);
});
