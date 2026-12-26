// Questions are answered while a task works, changes go to it (src/agent/aside.js, src/channel/claude-talker.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { askAhead, answerTo, onlySays, record, sort } from "../src/agent/aside.js";
import { Talker, TALK_PROMPT } from "../src/channel/claude-talker.js";
import { instantPlan } from "../src/agent/instant.js";

test("a question, a change and what only a model can tell", () => {
  for (const q of ["How far are you?", "What's the capital of Peru?", "Oh, and which mountain are you looking at?", "Who wrote The Little Prince?", "Is it raining in Lyon?", "Do you know how high it is?", "Hey Jarvis, why is it blue?", "Could you tell me who painted it?"]) assert.equal(sort(q), "question", q);
  for (const c of ["Make it blue.", "Can you make it blue?", "Actually, leave Mont Blanc out.", "Skip Sochi, and do the ones in Turin instead.", "Could you put the year first?", "Add milk to it.", "Oh, and open the second one as well.", "Will you sort it by date?"]) assert.equal(sort(c), "change", c);
  for (const u of ["Tell me your time when it's done.", "The blue one looked nicer.", "I don't have a cat any more."]) assert.notEqual(sort(u), "question", u);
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
