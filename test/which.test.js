// "Keep / close / reload {which} in {app}" (src/agent/which/, native-tools/which-ones.js) on a small Mac that is not real: what is said, and what is
// really open afterwards. The variations are in which-variations.js; a refusal has to leave everything as it was.
import test from "node:test";
import assert from "node:assert/strict";
import { runWhichOnes } from "../src/agent/native-tools/which-ones.js";
import { whichBegun, whichPlan } from "../src/agent/which/plan.js";
import { Live } from "../src/agent/live/live.js";
import { planPart } from "../src/agent/live/plan.js";
import { whichWords } from "../src/agent/which/words.js";
import { fits } from "../src/agent/which/pick.js";
import { instantPlan } from "../src/agent/instant.js";
import { InstantBrain } from "../src/agent/instant-brain.js";
import { AgentRun } from "../src/agent/loop.js";
import { DIRS, DOCS, MORE, PICS, TABS, VARIATIONS } from "./which-variations.js";

const ID = { Safari: "com.apple.Safari", Finder: "com.apple.finder", TextEdit: "com.apple.TextEdit", Preview: "com.apple.Preview", Notes: "com.apple.Notes", Mail: "com.apple.mail", Weather: "com.apple.weather" };
const nameOf = (id) => Object.keys(ID).find((k) => ID[k].toLowerCase() === String(id).toLowerCase() || k === id);
const find = (n) => ["Safari", "Finder", "TextEdit", "Preview", "Notes", "Mail", "Weather", "Music", "Calculator"].find((a) => a.toLowerCase() === String(n).trim().toLowerCase()) ?? null;

function mac({ tabs = TABS, active, front = "Safari", unsaved = [], running = [], reuse = false, second = [] } = {}) {
  let n = 10;
  const m = { front, saved: [], reloaded: [], did: [], windows: [], tabs: [], apps: new Set(["Finder", "Safari", "TextEdit", "Preview", "Notes", ...running]) };
  const win = (app, title) => { const id = ++n; m.windows.push({ id, app, bundle: ID[app], title, seen: true }); return id; };
  const safari = (titles, on) => { const id = win("Safari", on ?? titles.at(-1)); if (titles.length > 1) titles.forEach((t) => m.tabs.push({ key: `k${++n}`, window: id, app: "Safari", title: t, active: t === (on ?? titles.at(-1)) })); return id; };
  safari(tabs, active);
  if (second.length) safari(second);
  for (const d of DIRS) win("Finder", d);
  for (const d of DOCS) win("TextEdit", d);
  for (const d of PICS) win("Preview", d);
  win("Notes", "Notes");
  const row = (id) => m.tabs.filter((t) => t.window === id), top = (app) => m.windows.find((w) => w.app === app);
  const drop = (id) => { m.windows = m.windows.filter((w) => w.id !== id); m.tabs = m.tabs.filter((t) => t.window !== id); };
  const closeTab = (key) => {
    const t = m.tabs.find((x) => x.key === key);
    if (!t) return "gone";
    const all = row(t.window), i = all.indexOf(t);
    if (reuse) { all.slice(i, -1).forEach((x, k) => { x.title = all[i + k + 1].title; x.active = all[i + k + 1].active; }); m.tabs = m.tabs.filter((x) => x !== all.at(-1)); } // Safari gives the place on
    else m.tabs = m.tabs.filter((x) => x !== t);
    const left = row(t.window);
    if (left.length && !left.some((x) => x.active)) left[Math.min(i, left.length - 1)].active = true;
    if (left.length) m.windows.find((w) => w.id === t.window).title = left.find((x) => x.active).title; else drop(t.window);
    if (left.length === 1) m.tabs = m.tabs.filter((x) => x.window !== t.window); // one tab: no row
    return "closed";
  };
  m.open = (app) => (app === "Safari" ? m.windows.filter((w) => w.app === app).flatMap((w) => (row(w.id).length ? row(w.id).map((t) => t.title) : [w.title])) : m.windows.filter((w) => w.app === app).map((w) => w.title));
  m.op = async (op, a) => {
    m.did.push(op);
    if (op === "opened") return structuredClone({ windows: m.windows, tabs: a.tabs.some((b) => nameOf(b) === "Safari") ? m.tabs : [], asked: a.tabs.map((b) => ID[nameOf(b)]).filter(Boolean), front: ID[m.front] ?? m.front, apps: [...m.apps].map((name) => ({ name, id: ID[name] ?? name })) });
    if (op === "window") { const w = top(nameOf(a.app)); if (!w) throw new Error("no window"); return { windowId: w.id, title: m.windows.filter((x) => x.app === w.app).map((x) => x.title) }; }
    if (op === "menu") {
      const app = nameOf(a.app), [menu, item] = a.path;
      if (item === "Close Other Tabs") { for (const t of row(top(app).id).filter((x) => !x.active)) closeTab(t.key); return {}; }
      const w = menu === "Window" && m.windows.find((x) => x.app === app && x.title === item);
      if (!w) throw new Error("no such item");
      m.windows = [w, ...m.windows.filter((x) => x !== w)]; return {};
    }
    if (op === "save_sheet") return { sheet: false };
    if (op === "close_these") {
      const said = {};
      for (const k of a.tabs) said[k] = closeTab(k);
      for (const id of a.windows) { const w = m.windows.find((x) => x.id === id); said[id] = !w ? "gone" : unsaved.includes(w.title) && !m.saved.includes(w.title) ? "unsaved" : (drop(id), "closed"); }
      return { said };
    }
    throw new Error(`unknown ${op}`);
  };
  const x = {
    ax: async () => m.tabs.filter((t) => t.window === top("Safari").id).map((t, i) => `${i + 1} radio button ${t.title}`).join("\n"),
    click: async (_app, i) => { const r = row(top("Safari").id); r.forEach((t, k) => { t.active = k === i - 1; }); top("Safari").title = r[i - 1].title; },
    key: async (app, key) => { if (key === "cmd+r") m.reloaded.push(row(top("Safari").id).find((t) => t.active)?.title ?? top("Safari").title); if (key === "cmd+s") m.saved.push(top(nameOf(app)).title); },
    raise: async (app) => { m.front = app; return true; },
  };
  m.rt = { executor: { op: m.op }, engine: { x } };
  m.inFront = () => row(top("Safari")?.id).find((t) => t.active)?.title ?? top("Safari")?.title;
  return m;
}
const say = async (m, words) => {
  const plan = whichPlan(words, instantPlan(words, { find, os: "darwin" }));
  if (!plan) return { refused: "no such words" };
  const { args } = plan.rounds[0][0], out = await runWhichOnes({ ...args, else: undefined }, { rt: m.rt });
  return /^error/.test(out.text) ? { refused: out.text } : { text: out.text };
};
const state = (m) => ["Safari", "Finder", "TextEdit", "Preview", "Notes"].map((a) => m.open(a));

for (const v of [...VARIATIONS, ...MORE]) test(`${v.no ? "refused: " : ""}${v.say}`, async () => {
  const doc = v.front && !TABS.includes(v.front) ? v.front : null, m = mac({ tabs: v.tabs, active: v.active, unsaved: v.unsaved, front: doc ?? "Safari" }), was = state(m), r = await say(m, v.say);
  if (v.no) { assert.ok(r.refused, `was done: ${r.text}`); assert.deepEqual(state(m), was, "nothing was touched"); return; }
  assert.ok(r.text, r.refused);
  const app = v.app ?? doc ?? "Safari", others = state(mac({ tabs: v.tabs }));
  assert.deepEqual(m.open(app).sort(), [...v.left].sort());
  ["Safari", "Finder", "TextEdit", "Preview", "Notes"].forEach((a, i) => { if (a !== app) assert.deepEqual(m.open(a).sort(), others[i].sort(), `${a} stays as it was`); });
  if (v.reloaded) assert.deepEqual(m.reloaded, v.reloaded);
  if (v.saved) assert.deepEqual(m.saved, v.saved);
  if (v.front && !doc) assert.equal(m.inFront(), v.front);
});

test("the sentences of the everyday test are all read, and the hard ones come out right", () => {
  const steps = (s) => whichWords(s)?.steps;
  assert.deepEqual(steps("Close the weather tab. No wait, the football tab, not weather."), [{ do: "close", names: ["football"], kind: "tab", spare: ["weather"] }]);
  assert.deepEqual(steps("Don't close weather, only football."), [{ do: "close", names: ["football"], spare: ["weather"] }]);
  assert.deepEqual(steps("Go to the recipes tab, reload it, then close all the other tabs."), [{ do: "show", names: ["recipes"], kind: "tab" }, { do: "reload", self: true, kind: "tab" }, { do: "close", others: true, kind: "tab" }]);
  assert.deepEqual(steps("Recipes tab: reload it. After that close every other tab."), steps("Go to the recipes tab, reload it, then close all the other tabs."));
  for (const s of ["Close garden and football, keep the rest.", "I want the garden and football tabs gone.", "Keep weather and music, close everything else.", "Close all tabs, but not weather and not music.", "I don't need this tab any more, close it.", "Get rid of all the other tabs."]) assert.ok(steps(s), s);
});

test("a close that takes a place on in the row of tabs still hits the right ones", async () => {
  const m = mac({ reuse: true }), r = await say(m, "Close the garden tab and the football tab.");
  assert.ok(r.text, r.refused); assert.deepEqual(m.open("Safari"), ["Recipes", "Weather", "Music"]);
});

test("a name alone that is an app which is on, or no tab at all, goes the way it went before", async () => {
  const plan = whichPlan("Close Weather.", instantPlan("Close Weather.", { find, os: "darwin" })), { args } = plan.rounds[0][0];
  assert.deepEqual(args.else, { name: "mac", args: { do: "close_all", only: ["Weather"] } }); assert.equal(plan.bare, true);
  const m = mac({ running: ["Weather"] }), out = await runWhichOnes({ ...args, else: undefined }, { rt: m.rt });
  assert.match(out.text, /^error: a tab or window and an app of that name/); assert.deepEqual(m.open("Safari"), TABS);
  const n = mac(); assert.match((await runWhichOnes({ ...args, else: undefined }, { rt: n.rt })).text, /^ok: Closed Weather\./); assert.deepEqual(n.open("Safari"), TABS.filter((t) => t !== "Weather"));
  const off = mac({ tabs: ["Garden", "Music"], running: ["Weather"] }); assert.match((await runWhichOnes({ ...args, else: { name: "own_answer", args: {} } }, { rt: off.rt })).text ?? "", /./); assert.deepEqual(off.open("Safari"), ["Garden", "Music"], "no such tab: the way it went before");
  for (const s of ["Close Safari.", "Close Notes and TextEdit.", "Close everything except Claude and Safari.", "Close the door."]) assert.equal(whichPlan(s, null), null, s);
  const calc = mac({ tabs: ["Garden", "Calculator - Google"], running: ["Calculator"] }), close = whichPlan("Close the calculator.", null).rounds[0][0].args;
  assert.match((await runWhichOnes(close, { rt: calc.rt })).text, /^error: an app of that name is open$/); assert.equal(calc.open("Safari").length, 2);
  assert.equal(whichPlan("Close all windows.", null), null, "of every app: many-apps.js");
  assert.equal(whichPlan("Close this tab.", instantPlan("Close this tab.", { find, os: "darwin" })), null, "one key already");
});

test("tabs in another window are left alone and told; what cannot be saved stays open and is told", async () => {
  const m = mac({ second: ["Mail", "News"] }), r = await say(m, "Close all the other tabs.");
  assert.match(r.text, /2 in another window stay open too/); assert.deepEqual(m.open("Safari"), ["Music", "Mail", "News"]);
  const n = mac({ front: "TextEdit", unsaved: ["Plan.rtf"] }); n.rt.engine.x.key = async () => {}; // saving does nothing
  const s = await say(n, "Close the plan document.");
  assert.match(s.refused, /did not close|could not be saved/); assert.ok(n.open("TextEdit").includes("Plan.rtf"));
});

test("while they speak: a name alone waits for the end of the sentence, and the tab of that name is no app", () => {
  process.env.OPENSKYDIVE_WHICH = "1";
  try {
    assert.equal(planPart("close weather", {}, { plan: (t) => instantPlan(t, { find, os: "darwin" }) }).whole, true);
    assert.equal(planPart("go to the music", {}, { plan: (t) => instantPlan(t, { find, os: "darwin" }) }).ends, true, "the next word may be “tab”");
    assert.ok(whichBegun("don't close weather") && whichBegun("close garden and football") && !whichBegun("close the deal with Anna"));
  } finally { delete process.env.OPENSKYDIVE_WHICH; }
  assert.equal(planPart("close weather", {}, { plan: (t) => instantPlan(t, { find, os: "darwin" }) }).whole, undefined, "off: as it was before");
  for (const [t, action] of [["Reload this tab.", "reload"], ["Load this page again.", "reload"], ["Reopen the tab I just closed.", "reopen_tab"], ["Undo closing that tab.", "reopen_tab"], ["Bring back the last tab.", "reopen_tab"]]) assert.deepEqual(instantPlan(t, { find, os: "darwin" })?.rounds[0][0].args, { action }, t);
});

test("as a whole run: the tool does it and its answer is said; what is not clear goes to the agent with the reason, and nothing was touched", async () => {
  const start = async (m, words) => {
    const brain = new InstantBrain(whichPlan(words, instantPlan(words, { find, os: "darwin" })), { leave: () => true }), tools = [];
    const run = new AgentRun({ id: "r", instruction: words, brain, rt: { cfg: {}, log() {}, run: (fn) => fn(), ...m.rt }, agent: "Jarvis", verify: false, emit: (e) => { if (e.type === "tool" && e.state !== "started") tools.push([e.name, e.state]); } });
    const r = (await run.start()) ?? run.result;
    run.release();
    return { r, left: brain.left, tools };
  };
  const m = mac(), a = await start(m, "Close the garden tab and the football tab.");
  assert.deepEqual(a.tools, [["which_ones", "done"]]); assert.equal(a.r.text, "Closed Garden and Football. Recipes, Weather and Music are still open."); assert.equal(a.left, null);
  const n = mac(), b = await start(n, "Close the garden tab and the holiday tab.");
  assert.match(b.left, /nothing open is called “holiday”/); assert.deepEqual(n.open("Safari"), TABS);
});

test("while they speak nothing of it is done, and the whole sentence comes back whole, corrections too", () => {
  for (const words of ["Close the weather tab. No wait, the football tab, not weather.", "Keep weather and music, close everything else.", "Don't close weather, only football.", "Close garden and football, keep the rest."]) {
    const did = [], asked = [], timers = { setTimeout: (fn) => { due.push(fn); return due.length; }, clearTimeout: () => {} }, due = [];
    process.env.OPENSKYDIVE_WHICH = "1";
    try {
      const live = new Live({ log() {}, timers, act: async (calls) => { did.push(calls); return { ok: true, text: "" }; }, agent: (w) => { if (whichBegun(w)) return null; asked.push(w); return null; } });
      const all = words.split(" ");
      for (let i = 2; i <= all.length; i++) live.heard("t", all.slice(0, i).join(" "), { first: true });
      for (const fn of due.splice(0)) fn();
      const left = live.settle(words);
      assert.deepEqual(did, [], words); assert.ok(left === null || left.rest === words, `${words}: ${left?.rest}`);
      assert.ok(whichPlan(words), words);
    } finally { delete process.env.OPENSKYDIVE_WHICH; }
  }
});

test("names are whole words of a title", () => {
  for (const [n, t, want] of [["recipe", "Recipes", 2], ["foot ball", "Football - BBC", 1], ["letter", "Letter.rtf", 2], ["art", "Party", 0], ["you tube", "Piano - YouTube", 1], ["café", "Cafe Lisboa", 1]]) assert.equal(fits(n, t), want, `${n} / ${t}`);
});
