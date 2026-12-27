// Spoken-style use (2026-12-25): tasks work in front, everyday words start at once, a conversation only takes what is meant
// for the app, and words that ask for nothing leave nothing on the screen.
import test from "node:test";
import assert from "node:assert/strict";
import { Stage, showsAt, worksInFront } from "../src/agent/stage.js";
import { instantPlan } from "../src/agent/instant.js";
import { clockAnswer, instantWords } from "../src/agent/instant-words.js";
import { classifyIntent, plainlyMeant } from "../src/agent/intent.js";

const find = (n) => ({ notes: "Notes", safari: "Safari", claude: "Claude", calculator: "Calculator" })[String(n).toLowerCase()] ?? null;
const first = (t) => instantPlan(t, { find, os: "darwin" })?.rounds.flat().map((c) => [c.name, ...Object.values(c.args)].join(" "));

test("the stage is on for the app's own service and when the setting says so, and only on a Mac", () => {
  const rt = (front) => ({ cfg: { agent: front === undefined ? {} : { front } } });
  assert.equal(worksInFront(rt(), {}, "darwin"), false);
  assert.equal(worksInFront(rt(), { OPENSKYDIVE_FRONT: "1" }, "darwin"), true);
  assert.equal(worksInFront(rt(false), { OPENSKYDIVE_FRONT: "1" }, "darwin"), false);
  assert.equal(worksInFront(rt(true), {}, "win32"), false);
});

test("an app comes up once, when the task goes to it, and a finished note is shown", async () => {
  const raised = [], ran = [];
  const s = new Stage({ cfg: {} }, { on: true, raise: async (a) => raised.push(a), run: (cmd, args, o, cb) => { ran.push([cmd, args.at(-1)]); cb(null); } });
  await s.enter("Notes"); await s.enter("notes"); await s.enter("Safari");
  assert.deepEqual(raised, ["Notes", "Safari"]);
  s.show("new_note", {}, { text: "ok: made", id: "x-coredata://1" });
  await s.last;
  assert.deepEqual(ran, [["osascript", "x-coredata://1"]]);
  assert.equal(showsAt("new_note", {}, { text: "error: no" }), null);
  const off = new Stage({ cfg: {} }, { on: false, raise: async (a) => raised.push(a) });
  assert.equal(await off.enter("Mail"), false);
});

test("everyday words are instant, in the languages the app listens in", () => {
  assert.deepEqual(first("close the Claude app"), ["mac close_all Claude"]);
  assert.deepEqual(first("ferme Claude"), ["mac close_all Claude"]);
  assert.deepEqual(first("ouvre Notes et Safari"), ["open_app Notes", "open_app Safari"]);
  assert.deepEqual(first("open up Notes please"), ["open_app Notes"]);
  assert.deepEqual(first("mets le volume à 30"), ["mac_settings 30"]);
  assert.deepEqual(first("turn it up a bit"), ["mac_settings up"]);
  assert.deepEqual(first("open YouTube"), ["open_app browser https://youtube.com"]);
  assert.equal(instantWords("open YouTube", () => "YouTube"), "open YouTube");
  assert.deepEqual(first("search Safari for the best pizza"), ["open_app Safari the best pizza"]);
  assert.equal(instantPlan("search Safari for the best pizza then open the first one", { find, os: "darwin" }), null);
});

test("the time and a sum need no model, and a sum never fails for what the screen shows", () => {
  const at = new Date(2026, 11, 25, 9, 5);
  assert.equal(clockAnswer("what time is it", at), "It is 09:05.");
  assert.equal(clockAnswer("quelle heure est-il", at), "Il est 09:05.");
  assert.equal(clockAnswer("what time is the meeting", at), null);
  const sum = instantPlan("open Calculator and compute 128 times 36", { find, os: "darwin" });
  assert.deepEqual(sum.check(sum.rounds.flat().map(() => "no change")), { ok: true, text: "128 × 36 = 4608." });
});

test("later in a conversation only words meant for the app go through", async () => {
  for (const t of ["open Notes", "what's the weather in Paris", "ouvre mes photos", "add milk to my list"]) assert.equal(plainlyMeant(t), true, t);
  for (const t of ["what did he say to you", "the fries were cold again", "Nike", "he got"]) assert.equal(plainlyMeant(t), false, t);
  assert.equal((await classifyIntent(null, "un eau chaude", {}, { strict: true })).instruction, false);
  assert.equal((await classifyIntent(null, "un eau chaude", {})).instruction, true);
});

test("a reason and an order in one sentence is a request, also without the name", () => {
  assert.equal(plainlyMeant("My uncle can't have cow's milk, so please add pecorino romano as well, and put a star next to the ones he can eat.", {}), true);
  assert.equal(plainlyMeant("Wait, they want the blue diamond too, so pick that up before you go out.", {}), true);
  for (const talk of ["He was late again, so we went without him.", "It was raining, so nobody came to the party.", "The shop was shut, so much for that idea.", "I was tired, so I went to bed.", "It's cold, so wearing a scarf helps."]) assert.equal(plainlyMeant(talk, {}), false, talk);
});

test("a question that begins with a little word is a question", () => {
  for (const q of ["On which day did I say my talk is?", "In what year was it built?", "For how many people is the table?"]) assert.equal(plainlyMeant(q, {}), true, q);
  assert.equal(plainlyMeant("On the way home we stopped for bread.", {}), false);
});

test("what puts a mistake right is meant for Jarvis, once it did something", () => {
  const after = { lastAnswer: "The article is written." };
  for (const t of ["Oh, I counted wrong, there were 24 jars, not 18.", "My mistake, the meeting is on Tuesday.", "The parcel was for my neighbour, not my sister."]) assert.equal(plainlyMeant(t, after), true, t);
  assert.equal(plainlyMeant("Oh, I counted wrong, there were 24 jars, not 18.", {}), false);
  for (const t of ["She said it was cheaper there, not here.", "The weather is lovely today."]) assert.equal(plainlyMeant(t, after), false, t);
});
