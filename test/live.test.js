// Doing while they speak (src/agent/live/): each part of a sentence starts before the sentence is over, once, and "no wait" takes it back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Live } from "../src/agent/live/live.js";
import { planPart } from "../src/agent/live/plan.js";
import { siteNamed } from "../src/agent/live/sites.js";
import { parts } from "../src/agent/live/split.js";
import { results } from "../src/agent/live/web-tools.js";

const APPS = ["Safari", "Notes", "Chess", "Maps", "Calculator", "TextEdit"], find = (n) => APPS.find((a) => a.toLowerCase() === String(n).toLowerCase().trim()) ?? null;
const { instantPlan } = await import("../src/agent/instant.js");
const plan = (t, at) => planPart(t, at, { plan: (x) => instantPlan(x, { find, os: "darwin" }) });
const texts = (t) => parts(t).parts.map((p) => p.text);
const tick = () => new Promise((r) => setImmediate(r));

/** Speaks a list of [ms, words so far] and returns what was done when. */
async function speak(steps, { agent, fail = () => false, final = true } = {}) {
  let now = 0; const timers = [], log = [];
  const clock = { setTimeout: (fn, ms) => { const t = { at: now + ms, fn }; timers.push(t); return t; }, clearTimeout: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); } };
  const to = async (ms) => { for (;;) { const t = timers.filter((x) => x.at <= ms).sort((a, b) => a.at - b.at)[0]; if (!t) break; now = t.at; timers.splice(timers.indexOf(t), 1); t.fn(); await tick(); } now = ms; };
  const live = new Live({ plan, now: () => now, timers: clock, agent, act: async (calls, words) => { log.push({ at: now, words, calls }); return { ok: !fail(words), text: fail(words) ? "no" : `did ${words}`, undo: async () => { log.push({ at: now, undo: words }); } }; } });
  for (const [ms, text] of steps) { await to(ms); live.heard("t", text); for (let i = 0; i < 6; i++) await tick(); }
  await to(steps.at(-1)[0] + 600);
  const end = final ? live.settle(steps.at(-1)[1]) : null;
  for (let i = 0; i < 20; i++) await tick();
  return { log, end, live };
}

test("a sentence is cut into what it asks for", () => {
  assert.deepEqual(texts("Open Safari, go to YouTube, search for piano music and play the first one."), ["Open Safari", "go to YouTube", "search for piano music", "play the first one"]);
  assert.deepEqual(texts("search for cats and dogs and then open the first result"), ["search for cats and dogs", "open the first result"]);
  assert.deepEqual(texts("make a note saying buy milk and call mum"), ["make a note saying buy milk and call mum"]);
  assert.deepEqual(texts("search for how to open and close files"), ["search for how to open and close files"]);
});
test("a change of mind puts the part right", () => {
  assert.deepEqual(texts("open Safari, no wait, Notes instead"), ["open Notes"]);
  assert.deepEqual(texts("Open Safari and set the volume to 30, no wait, 20 and open Chess"), ["Open Safari", "set the volume to 20", "open Chess"]);
  assert.equal(parts("open Notes, never mind").back, true);
  assert.deepEqual(texts("Actually open Notes"), ["open Notes"]);
});
test("each part is done while the next one is being said, in order and once", async () => {
  const { log, end } = await speak([[400, "Open"], [800, "Open Safari."], [1100, "Open Safari, go to YouTube."], [1500, "Open Safari, go to YouTube, search for"], [2300, "Open Safari, go to YouTube, search for piano music."], [2700, "Open Safari, go to YouTube, search for piano music and play the"], [3200, "Open Safari, go to YouTube, search for piano music and play the first one."]]);
  assert.deepEqual(log.map((l) => l.words), ["Open Safari", "go to YouTube", "search for piano music", "play the first one"]);
  assert.ok(log[0].at <= 1100 && log[1].at <= 1500 && log[2].at <= 2830 && log[3].at <= 3430, JSON.stringify(log.map((l) => l.at)));
  assert.equal(log[2].calls[0].args.url, "https://www.youtube.com/results?search_query=piano%20music");
  assert.deepEqual([end.rest, end.verdict().ok], ["", true]);
});
test("words that go on change what was done, and nothing is done twice", async () => {
  const { log } = await speak([[300, "search for piano."], [1300, "search for piano music"], [2100, "search for piano music and open Notes"]]);
  assert.deepEqual(log.map((l) => l.undo ? `undo ${l.undo}` : l.words), ["search for piano", "search for piano music", "open Notes"]);
  assert.equal(log[1].calls[0].args.tab, "same");
});
test("no wait: stopped, taken back, and the new words followed", async () => {
  const { log } = await speak([[300, "open Safari"], [900, "open Safari, no wait"], [1500, "open Safari, no wait, Notes instead"]]);
  assert.deepEqual(log.map((l) => l.undo ? `undo ${l.undo}` : l.words), ["open Safari", "undo open Safari", "open Notes"]);
});
test("sending, deleting, buying and dictated words wait for the whole sentence", async () => {
  for (const words of ["open Notes and delete the last one and open Maps", "open Notes and make a note saying hello there"]) {
    const { log, end } = await speak([[300, "open Notes"], [900, words]]);
    assert.deepEqual(log.map((l) => l.words), ["open Notes"]);
    assert.ok(end.rest.length > 5);
  }
});
test("what needs thinking goes to the agent at once, and the rest as it is said", async () => {
  const told = [], run = { result: null, steer: (t) => told.push(t), stop() {} }; let begun = null;
  const { log, end } = await speak([[300, "open Safari"], [800, "open Safari and compare the two newest iPhones"], [1500, "open Safari and compare the two newest iPhones and write"], [2100, "open Safari and compare the two newest iPhones and tell me the cheaper one"]], { agent: (words, c) => { begun = { words, c }; return run; } });
  assert.deepEqual(log.map((l) => l.words), ["open Safari"]);
  assert.equal(begun.words, "compare the two newest iPhones");
  assert.match(begun.c.live(), /Done already.*open Safari/);
  assert.match(told.at(-1), /tell me the cheaper one/);
  assert.equal(end.agentRun, run);
  assert.equal(begun.c.speaking.open, false);
});
test("a part that fails is told, and what comes after it waits", async () => {
  const { log, end } = await speak([[300, "open Notes"], [900, "open Notes and open Maps"], [1500, "open Notes and open Maps and open Chess"]], { fail: (w) => /Notes/.test(w) });
  assert.deepEqual(log.map((l) => l.words), ["open Notes"]);
  assert.equal(end.verdict().ok, false);
  assert.match(end.note(), /Tried and not done: open Notes/);
});
test("sites by the names people use, and the results of a page", () => {
  assert.equal(siteNamed("the YouTube website"), "youtube"); assert.equal(siteNamed("Notes"), null);
  assert.equal(plan("search for Mars", { site: "wikipedia" }).calls[0].args.url, "https://en.wikipedia.org/wiki/Special:Search?search=Mars");
  assert.equal(plan("search for Mars", {}).calls[0].args.url, "https://www.google.com/search?q=Mars");
  assert.equal(plan("play the first one", {}), null);
  const ax = "1 heading Suggested products\n2 link Ad: a piano\n5 heading Calm Piano Music 2 hours\n\t6 link Calm Piano Music 2 hours, Help: Calm\n9 heading most beautiful\n\t10 link most beautiful";
  assert.deepEqual(results(ax).map((r) => r.index), [6, 10]);
});
test("a correction keeps the site, and a sentence goes on after a pause where it was", async () => {
  assert.deepEqual(texts("Search for lemon cake on YouTube, actually, carrot cake, and play the second one."), ["Search for carrot cake on YouTube", "play the second one"]);
  assert.deepEqual(planPart("find out when Mozart was born", { site: "wikipedia" }), null);
  assert.equal(planPart("Open a new tab", { site: "amazon" }).calls[0].args.action, "new_tab");
  assert.equal(planPart("click Downloads", { site: "web" }).calls[0].name, "first_rule");
  assert.equal(planPart("And search for old maps", { site: "reddit" }).calls[0].args.tab, "same");
});
test("several apps after one open are opened one after the other", async () => {
  const { log } = await speak([[300, "Open Notes"], [900, "Open Notes, then Chess"], [1900, "Open Notes, then Chess, and open Maps"]]);
  assert.deepEqual(log.map((l) => l.undo ? `undo ${l.undo}` : l.words), ["Open Notes", "Open Chess", "open Maps"]);
});
test("an app with a weighty word in its name opens at once", async () => {
  const { log } = await speak([[300, "Open Chess and open TextEdit"], [900, "Open Chess and open TextEdit"]]);
  assert.equal(log.length, 2);
  assert.equal(planPart("open Font Book", {}, { plan: () => ({ rounds: [[{ name: "open_app", args: { app: "Font Book" } }]] }) }).calls[0].name, "show_app");
});

test("an app opened first does not turn the next request into something to open", async () => {
  const l = new Live({ act: async () => ({ ok: true, text: "" }), log: () => {} });
  l.plan = (t) => (/^open (?:mail|notes)$/i.test(t) ? { calls: [{ name: "show_app", args: { app: t.slice(5) } }] } : null);
  assert.deepEqual(l.widen([{ text: "Open Mail and send the draft to me", over: true }]).map((p) => p.text), ["Open Mail", "send the draft to me"]);
  assert.deepEqual(l.widen([{ text: "Open Mail and Notes", over: true }]).map((p) => p.text), ["Open Mail", "Open Notes"]);
});

test("an app named after \"the\" waits for the rest of the name: go to the music … tab", () => {
  const l = new Live({ act: async () => ({ ok: true, text: "" }), log: () => {} }), app = { calls: [{ name: "show_app", args: { app: "Music" } }] };
  const stands = (text, more = {}) => l.hold({ list: [{ text, ended: true }], ...more }, 0, app);
  for (const t of ["go to the music.", "Start the memo.", "and then show me the notes."]) assert.equal(stands(t), 900, t);
  for (const t of ["open the calculator.", "go to Safari.", "Launch the music."]) assert.equal(stands(t), 220, t);
  assert.equal(stands("go to the music.", { quiet: true }), 0, "the voice has fallen quiet: the words are whole");
});

test("a lone verb waits for its thing, and a step put right goes on although the first try failed", async () => {
  const done = [], l = new Live({ act: async (c) => { await new Promise((r) => setTimeout(r, 60)); done.push(c[0].name); return { ok: c[0].name !== "bad", text: "" }; }, log: () => {} });
  l.plan = (t) => (/chess$/i.test(t) ? { calls: [{ name: "bad", args: {} }], at: {} } : /board$/i.test(t) ? { calls: [{ name: "good", args: {} }], at: {} } : null);
  l.heard("a", "hide chess and then hide");
  await new Promise((r) => setTimeout(r, 20));
  l.heard("a", "hide chess board and then hide");
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(done.includes("good"), String(done));
});

test("a button heard in the singular first is pressed once", async () => {
  const done = [], l = new Live({ act: async (c) => { done.push(c[0].args.act); return { ok: true, text: "" }; }, log: () => {} });
  l.plan = (t) => (/^click/i.test(t) ? { calls: [{ name: "first_rule", args: { act: t } }], at: {} } : null);
  l.heard("b", "click download and then hide");
  await new Promise((r) => setTimeout(r, 20));
  l.heard("b", "click downloads and then hide");
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(done.length, 1, String(done));
});

test("the second half of a sentence cut by a pause waits for the first", async () => {
  const done = [], l = new Live({ act: async (c) => { await new Promise((r) => setTimeout(r, c[0].args.ms)); done.push(c[0].name); return { ok: true, text: "" }; }, log: () => {} });
  l.plan = (t) => (/^open/i.test(t) ? { calls: [{ name: "slow", args: { ms: 120 } }], at: {} } : /back$/i.test(t) ? { calls: [{ name: "quick", args: { ms: 1 } }], at: {} } : null);
  l.heard("one", "open the story", { final: true });
  l.heard("two", "go back", { final: true });
  await new Promise((r) => setTimeout(r, 250));
  assert.deepEqual(done, ["slow", "quick"]);
});

test("a name still being said is not pressed: the press waits for the quiet, and only the whole name goes", async () => {
  const { HALF_SAID } = await import("../src/agent/native-tools/press-here.js");
  let now = 0; const timers = [], done = [];
  const clock = { setTimeout: (fn, ms) => { const t = { at: now + ms, fn }; timers.push(t); return t; }, clearTimeout: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); } };
  const to = async (ms) => { for (;;) { const t = timers.filter((x) => x.at <= ms).sort((a, b) => a.at - b.at)[0]; if (!t) break; now = t.at; timers.splice(timers.indexOf(t), 1); t.fn(); for (let i = 0; i < 6; i++) await tick(); } now = ms; };
  const live = new Live({ plan, now: () => now, timers: clock, act: async ([c]) => { if (c.args.early && c.args.name !== "Save") return { ok: false, text: `error: ${HALF_SAID}` }; done.push([now, c.args.name]); return { ok: true, text: "ok" }; } });
  for (const [ms, text, quiet] of [[0, "Click on start."], [310, "Click on style."], [700, "Click on styles."], [900, "Click on styles.", true]]) { await to(ms); live.heard("t", text, { quiet }); for (let i = 0; i < 6; i++) await tick(); }
  await to(1400);
  assert.deepEqual(done.map(([, n]) => n), ["styles"]);
  assert.ok(done[0][0] <= 1100, `pressed at ${done[0][0]}`);
});
test("a statement that names things is thought about before the request comes; only new words are sent, other spellings once at the end", async () => {
  const told = [], run = { result: null, steer: (t) => told.push(t), stop() {} }; let begun = null;
  const agent = (words) => { begun ??= words; return run; };
  await speak([[600, "This is a form for a flat share."], [2200, "This is a form for a flat share. My answers are in Pyeongshan"], [3600, "This is a form for a flat share. My answers are in Pyeongsheng today"], [5200, "This is a form for a flat share. My answers are in Pyeongshang today, fill it in for me"]], { agent });
  assert.match(begun, /^This is a form for a flat share\. My answers/);
  assert.ok(told.length && told.length <= 3, JSON.stringify(told));
  assert.ok(told.slice(0, -1).every((t) => /^The user goes on: … /.test(t) && !/questionnaire|form/.test(t)), JSON.stringify(told));
  assert.match(told.at(-1), /fill it in/);
  begun = null; await speak([[600, "I am tired."], [1500, "I am tired. What now"]], { agent }); assert.equal(begun, null);
});

test("the drawing board is not opened while they speak: the whole sentence may ask for a picture (31 Dec 2026)", () => {
  for (const s of ["Open Excaladra in Safari", "Open Excalidraw", "Open Excalidraw in Safari"]) assert.equal(planPart(s), null, s);
  assert.ok(planPart("Open Safari"));
});
