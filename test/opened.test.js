// "Close everything you opened" (src/agent/opened.js): exactly that, Finder windows and tabs included, and never anything of the user's.
import test from "node:test";
import assert from "node:assert/strict";
import { fresh, Opened, plan, watched } from "../src/agent/opened.js";
import { ownPlan } from "../src/agent/many-apps.js";
import { Hands } from "../src/hands.js";

const APP = { Safari: "com.apple.Safari", Finder: "com.apple.finder", Maps: "com.apple.Maps", TextEdit: "com.apple.TextEdit" };
/** A small Mac: windows with tabs, and a helper that says what is there and closes what it is told to. */
function mac() {
  const m = { n: 100, windows: [], tabs: [], unsaved: new Set(), front: "Safari", running: new Set(["Finder", "Safari", "TextEdit"]), quit: [], log: [] };
  m.window = (app, title, { tabs = [], seen = true } = {}) => { const id = ++m.n; m.running.add(app); m.windows.push({ id, app, bundle: APP[app], title, seen }); for (const t of tabs) m.tab(id, t); return id; };
  m.tab = (window, title) => { for (const t of m.tabs) if (t.window === window) t.active = false; const key = `k${++m.n}`; m.tabs.push({ key, window, app: "Safari", title, active: true }); return key; };
  m.titles = () => [...m.windows.map((w) => w.title), ...m.tabs.map((t) => t.title)];
  const drop = (id) => { m.windows = m.windows.filter((w) => w.id !== id); m.tabs = m.tabs.filter((t) => t.window !== id); };
  m.op = async (op, a) => {
    if (op === "opened") { const on = a.tabs.includes("Safari"); return structuredClone({ windows: m.windows, tabs: on ? m.tabs : [], asked: on ? [APP.Safari] : [], front: APP[m.front], apps: [...m.running].map((name) => ({ name, id: APP[name] })) }); }
    if (op === "only_these") return { ok: true, yes: m.windows.filter((w) => w.bundle === a.app).every((w) => a.windows.includes(w.id) && !m.unsaved.has(w.id)) };
    const said = {};
    for (const k of a.tabs) { said[k] = m.tabs.some((t) => t.key === k) ? "closed" : "gone"; m.tabs = m.tabs.filter((t) => t.key !== k); }
    for (const id of a.windows) { said[id] = m.unsaved.has(id) ? "unsaved" : "closed"; if (said[id] === "closed") drop(id); }
    return { said };
  };
  m.hands = new Hands();
  m.talk = "a";
  m.book = new Opened({ op: m.op, talk: () => m.talk, hands: m.hands, wait: async () => {}, log: (s) => m.log.push(s),
    quit: async (b) => { const name = Object.keys(APP).find((k) => APP[k] === b); m.quit.push(name); m.running.delete(name); for (const w of m.windows.filter((x) => x.bundle === b)) drop(w.id); return { state: "quit" }; } });
  m.step = async (names, job, how = {}) => { await m.book.during({ names, ...how }, job); await m.book.late; };
  return m;
}

test("closes its own windows, tabs, Finder windows and apps in one go, and nothing of the user's", async () => {
  const m = mac(), theirs = m.window("Safari", "their mail", { tabs: ["their mail tab", "their news"] });
  m.window("Finder", "their folder"); m.window("TextEdit", "their letter");
  await m.step(["Safari"], async () => m.tab(theirs, "my page"));
  await m.step(["Safari"], async () => m.window("Safari", "my window", { tabs: ["my tab"] }));
  await m.step(["Maps"], async () => m.window("Maps", "my map"), { slow: true });
  await m.step(["Finder"], async () => { m.front = "Finder"; m.window("Finder", "my folder"); });
  await m.step(["TextEdit"], async () => m.window("TextEdit", "my document"));
  const r = await m.book.close();
  assert.deepEqual(m.titles(), ["their mail", "their folder", "their letter", "their mail tab", "their news"]);
  assert.deepEqual(m.quit, ["Maps"], "only the app it started is quit"); assert.equal(r.closed.length, 5); assert.deepEqual(r.left, []);
  assert.deepEqual((await m.book.close()).closed, [], "a second time there is nothing left");
});

test("what the user opens during the task is theirs: between two steps, or while they click and type", async () => {
  const m = mac(), w = m.window("Safari", "w", { tabs: ["a"] });
  await m.step(["Safari"], async () => m.tab(w, "mine"));
  m.tab(w, "theirs, between"); m.window("Finder", "theirs, between");
  await m.step(["Safari"], async () => { m.hands.set({ on: true, kind: "click", front: ["Mail"] }); m.tab(w, "theirs, from a link in Mail"); });
  await m.book.close();
  assert.deepEqual(m.titles(), ["w", "theirs, between", "a", "theirs, between", "theirs, from a link in Mail"]);
  assert.match(m.log.join(), /counts as theirs/);
});

test("a window of its own in which the user opened a tab loses only its own tab", async () => {
  const m = mac(); let id;
  await m.step(["Safari"], async () => { id = m.window("Safari", "mine", { tabs: ["my tab"] }); });
  m.tab(id, "their tab");
  const r = await m.book.close();
  assert.deepEqual(m.titles(), ["mine", "their tab"]); assert.match(r.left[0].why, /the user's/);
  m.tabs = []; await m.book.close(); assert.deepEqual(m.titles(), ["mine"], "one tab left, which Safari shows without a row: still theirs");
});

test("an app it started stays when the user opened a window in it; unsaved work stays and is named; keep stays", async () => {
  const m = mac(); let doc;
  await m.step(["Maps"], async () => m.window("Maps", "my map")); m.window("Maps", "their map");
  await m.step(["TextEdit"], async () => { doc = m.window("TextEdit", "Untitled"); }); m.unsaved.add(doc);
  await m.step(["Finder"], async () => m.window("Finder", "Japan plan"));
  const r = await m.book.close({ keep: ["japan"] });
  assert.deepEqual(m.quit, []); assert.deepEqual(m.titles(), ["their map", "Untitled", "Japan plan"]);
  assert.match(r.left.map((l) => `${l.name}: ${l.why}`).join("; "), /Japan plan.*it was to stay.*Untitled.*not saved/);
  m.unsaved.clear(); await m.book.close(); assert.deepEqual(m.titles(), ["their map"], "saved, and closed the next time");
});

test("a window without a row of tabs: its one tab is the user's when the row comes up", () => {
  const w = { id: 1, app: "Safari", bundle: "s", title: "x", seen: true }, at = (tabs) => ({ windows: [w], tabs, asked: ["s"], front: "s", apps: [{ name: "Safari", id: "s" }] });
  const two = [{ key: "their", window: 1, active: false }, { key: "mine", window: 1, active: true }];
  assert.deepEqual(fresh(at([]), at(two)).tabs.map((t) => t.key), ["mine"]);
  assert.deepEqual(fresh({ ...at([]), asked: [] }, at(two)).tabs, [], "nobody looked before: nothing is claimed");
  assert.deepEqual(fresh(at([two[0]]), at([{ key: "other", window: 1, active: true }])).tabs, [], "as many as before: none is new");
});

test("the first tab of its own window is its own, though it got a name only when a second one came", async () => {
  const m = mac(); let id;
  await m.step(["Safari"], async () => { id = m.window("Safari", "mine"); }); // one tab, no row
  await m.step(["Safari"], async () => { m.tab(id, "first"); m.book.made({ tab: m.tab(id, "second"), in: id }); });
  assert.equal((await m.book.close()).closed.length, 1); assert.deepEqual(m.titles(), []);
  await m.step(["Safari"], async () => { id = m.window("Safari", "mine"); }); m.tab(id, "first"); m.tab(id, "theirs"); // they opened one: which is which cannot be told
  await m.book.close(); assert.deepEqual(m.titles(), ["mine", "first", "theirs"]);
});

test("a window that was hidden before, or of an app the step was not about, is not claimed", () => {
  const before = { windows: [{ id: 1, app: "Safari", bundle: "s", seen: false }], tabs: [], asked: [], apps: [{ id: "s" }, { id: "m" }] };
  const after = { ...before, front: "s", windows: [{ id: 1, app: "Safari", bundle: "s", seen: true }, { id: 2, app: "Messages", bundle: "m", seen: true }] };
  assert.deepEqual(fresh(before, after, { names: ["Safari"] }), { windows: [], tabs: [], apps: [] });
});

test("a tab the helper opened itself counts at once, and only this conversation's things are closed", async () => {
  const m = mac(), w = m.window("Safari", "w", { tabs: ["theirs"] });
  m.book.made({ tab: m.tab(w, "earlier"), in: w }); m.talk = "b"; m.book.made({ tab: m.tab(w, "now"), in: w });
  await m.book.close(); assert.deepEqual(m.titles(), ["w", "theirs", "earlier"]);
  m.talk = "c"; await m.book.close(); assert.deepEqual(m.titles(), ["w", "theirs"], "after a pause: the last one that opened something");
});

test("a place in the row of tabs that now holds one of the user's tabs is not closed", async () => {
  const m = mac(), w = m.window("Safari", "w", { tabs: ["their news", "their mail"] }); let mine;
  await m.step(["Safari"], async () => { mine = m.tab(w, "my page"); });
  m.tabs = m.tabs.filter((t) => t.title !== "their mail"); m.tabs.find((t) => t.key === mine).title = "their mail"; // mine was closed, and its place used again
  await m.book.close(); assert.deepEqual(m.titles(), ["w", "their news", "their mail"]);
});

test("without a helper that can tell, a call goes on as before", async () => {
  assert.equal(await watched({}, "act", { app: "Safari" }, async () => 7), 7);
  const m = mac(); m.book.op = async () => { throw new Error("no such op"); };
  assert.equal(await m.book.during({ names: ["Safari"] }, async () => 8), 8); assert.deepEqual(m.book.mine, []);
  await assert.rejects(m.book.during({}, async () => { throw new Error("the step's own"); }), /the step's own/);
  assert.deepEqual(plan([], { windows: [], tabs: [], apps: [] }), { windows: [], tabs: [], apps: [], left: [] });
});

test("steps that open nothing go without a look; a click, a command key or steps still to come do not", { skip: process.platform !== "darwin" }, async () => {
  let looks = 0; const rt = { executor: { quit: async () => ({}), op: async () => { looks++; throw new Error("x"); } } }, go = async (args, more) => { looks = 0; await watched(rt, "act", args, async () => {}, more); return looks; };
  assert.equal(await go({ steps: [{ type: "a" }, { key: "up" }, { draw: [] }, { scroll: 1 }] }), 0); assert.equal(await go({ steps: [{ key: "up" }] }, true), 1);
  for (const s of [{ click: 3 }, { key: "cmd+n" }, { menu: "File > New" }, { type: "x\n" }]) assert.equal(await go({ steps: [{ key: "up" }, s] }), 1, JSON.stringify(s));
});

test("said in plain words, it needs no thought", () => {
  const find = (n) => ["Safari", "Preview", "Notes"].find((a) => a.toLowerCase() === n.toLowerCase()) ?? null, is = (t, args) => assert.deepEqual(ownPlan(t, find), args && { name: "close_opened", args }, t);
  for (const t of ["Close everything you opened.", "close all the windows you opened", "Please close all the tabs and windows that you've opened", "close whatever you opened for this", "quit all the apps you have opened"]) is(t, {});
  is("close everything you opened except Preview", { keep: ["Preview"] });
  for (const t of ["close everything", "close everything I opened", "close everything you opened except the blue one", "close everything you opened and open Notes", "close Safari"]) is(t, null);
});

test("whose the page in front is: Jarvis's own, or in doubt the user's", async () => {
  const m = mac(), theirs = m.window("Safari", "their window", { tabs: ["their page"] });
  assert.equal(await m.book.ownInFront("Safari"), false);
  await m.step(["Safari"], async () => m.tab(theirs, "my page"));
  assert.equal(await m.book.ownInFront("Safari"), true);
  for (const t of m.tabs) t.active = t.title === "their page"; // they went back to their own
  assert.equal(await m.book.ownInFront("Safari"), false);
  const none = mac();
  assert.equal(await none.book.ownInFront("Safari"), false);
});

test("at the end of a task the pages it only read go; the user's, those of an earlier task and the one in front stay", async () => {
  const m = mac(), theirs = m.window("Safari", "their mail", { tabs: ["their mail tab"] });
  await m.step(["Safari"], async () => m.tab(theirs, "from before"));
  await new Promise((ok) => setTimeout(ok, 5));
  const from = Date.now();
  await m.step(["Safari"], async () => m.tab(theirs, "zoo prices"));
  await m.step(["Safari"], async () => m.window("Safari", "my window", { tabs: ["castle hours", "castle prices"] }));
  m.window("TextEdit", "the table");
  const closed = await m.book.closeRead({ from });
  assert.deepEqual(m.titles(), ["their mail", "the table", "their mail tab", "from before"]);
  assert.equal(closed.length, 2); assert.deepEqual(await m.book.closeRead({ from }), []);
});
test("the page the user looks at stays when a browser is in front, and the last tab of a window that was there is never closed", async () => {
  const m = mac(), theirs = m.window("Safari", "their window", { tabs: ["start"] }), from = Date.now() - 1;
  await m.step(["Safari"], async () => m.tab(theirs, "read only"));
  await m.step(["Safari"], async () => m.tab(theirs, "what they asked for"));
  await m.book.closeRead({ from, shown: true });
  assert.deepEqual(m.titles(), ["their window", "start", "what they asked for"]);
});
test("with a browser in front only the pages of search results behind it go", async () => {
  const m = mac(), theirs = m.window("Safari", "their window", { tabs: ["their own - Google Search"] }), from = Date.now() - 1;
  for (const t of ["castle prices - Google Search", "castle hours at DuckDuckGo", "castle - Search", "The castle: prices", "zoo - Google Search"]) await m.step(["Safari"], async () => m.tab(theirs, t));
  await m.book.closeRead({ from, shown: true, searches: true });
  assert.deepEqual(m.titles(), ["their window", "their own - Google Search", "The castle: prices", "zoo - Google Search"], "the last one is in front");
});
test("a window of its own whose single tab shows no row of tabs goes too; a document window and the page in front do not", async () => {
  const m = mac(), from = Date.now() - 1;
  await m.step(["Safari"], async () => m.window("Safari", "zoo hours"));
  await m.step(["TextEdit"], async () => { m.front = "TextEdit"; m.window("TextEdit", "the table"); });
  await m.book.closeRead({ from, shown: false }); assert.deepEqual(m.titles(), ["the table"]);
  m.front = "Safari"; await m.step(["Safari"], async () => m.window("Safari", "what they look at"));
  await m.book.closeRead({ from, shown: true }); assert.deepEqual(m.titles(), ["the table", "what they look at"]);
});
