// Messy speech read by the Mac's own model (src/agent/understand.js): only what was really said is done; the rest is for the AI. And a live
// sentence that needs it (live/live.js).
import test from "node:test";
import assert from "node:assert/strict";
import { Understand, passes, said, sorted } from "../src/agent/understand.js";
import { Live } from "../src/agent/live/live.js";

test("a line counts only when its names were said", () => {
  assert.equal(passes("open Notes", "I want you to open the app"), null);
  assert.equal(passes("open Calendar", "fetch me my calendar"), "open Calendar");
  assert.equal(passes("open TextEdit", "open text edit"), "open TextEdit");
  assert.equal(passes("play WORDS on WEBSITE", "open the second video"), null);
  assert.equal(passes("search WEBSITE for weather in Paris", "I just want the weather in Paris"), "search Google for weather in Paris");
  assert.equal(passes("search WEBSITE for model a mug", "model a mug"), null);
  assert.equal(passes("close all apps", "close Safari"), null);
  assert.equal(passes("close all apps", "get rid of all of these windows"), "close all apps");
  assert.equal(passes("fill the screen from the dock at the top", "make it the main window filling the screen"), "make it fill the screen");
  assert.equal(passes("delete everything", "delete everything"), null);
  assert.equal(said("open GeoGuessr in Safari", "open GeoGuessr in Safari and play a game"), true);
});

test("what needs thinking keeps the person's own words, after the plain parts", () => {
  assert.deepEqual(sorted(["open Mail", "ask tell Tom that I call back"], "open mail and tell Tom that I call back").parts, [{ text: "open Mail", plain: true }, { text: "tell Tom that I call back", plain: false }]);
  assert.equal(sorted(["ask what are you doing"], "what are you doing"), null);
  assert.equal(sorted(["ask write a poem", "open Notes"], "write a poem and open notes"), null);
});

test("words are read once, and only the newest wait", async () => {
  const asked = [], u = new Understand({ ask: async (t) => { asked.push(t); await new Promise((r) => setTimeout(r, 15)); return { lines: ["open Calendar"] }; } });
  const a = u.read("pull up my"), b = u.read("pull up my cal"), c = u.read("fetch me my calendar please");
  assert.equal((await c).parts[0].text, "open Calendar"); await a; assert.equal(await b, null);
  await u.read("fetch me my calendar please"); assert.equal(asked.length, 2);
  const none = new Understand({ ask: async () => ({ missing: "off" }) }); assert.equal(await none.read("fetch me my calendar"), null); assert.equal(none.off, "off");
});

test("a sentence no pattern knows is done part by part, without the agent", async () => {
  const did = [], agents = [], lines = { "fetch me my calendar and then notes": ["open Calendar", "open Notes"] };
  const plan = (t) => (/^open (Calendar|Notes)$/.test(t) ? { calls: [{ name: "show_app", args: { app: t.slice(5) } }], at: {} } : null);
  const live = new Live({ act: async (c) => { did.push(c[0].args.app); return { ok: true, text: "" }; }, agent: (w) => { agents.push(w); return null; }, plan, understand: new Understand({ ask: async (t) => ({ lines: lines[t] ?? [`ask ${t}`] }) }) });
  live.heard("a", "so yeah basically just fetch me my calendar and then notes", { quiet: true });
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(did, ["Calendar", "Notes"]); assert.deepEqual(agents, []);
});

test("words said after what was read are never lost", async () => {
  const did = [], lines = { "fetch me my calendar": ["open Calendar"], "fetch me my calendar and then text edit": ["open Calendar", "ask text edit"] };
  const plan = (t) => (/^open (Calendar|TextEdit)$/.test(t) ? { calls: [{ name: "show_app", args: { app: t.slice(5) } }], at: {} } : null);
  const live = () => new Live({ act: async (c) => { did.push(c[0].args.app); return { ok: true, text: "" }; }, plan, understand: new Understand({ ask: async (t) => { await new Promise((r) => setTimeout(r, 20)); return { lines: lines[t] ?? [`ask ${t}`] }; } }) });
  const a = live(); a.heard("a", "fetch me my calendar", { quiet: true }); await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(did, ["Calendar"]);
  const s = a.settle("fetch me my calendar and then text edit"); // over before the longer words were read
  assert.equal(s.rest, "text edit"); assert.deepEqual(did, ["Calendar"]);
});
