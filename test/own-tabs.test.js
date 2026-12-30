// The tab of a game Jarvis started is told by its address, and only that one is reused or closed (30 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { reuseOwnGame } from "../src/agent/geoguessr/own-tabs.js";
import { oneTab } from "../src/agent/one-tab.js";

const game = (n) => `https://www.geoguessr.com/game/own${n}`, own = (u) => /\/game\/own/.test(u);
const safari = (rows, answer = "ok", front = 7) => { const said = []; return { said, script: async (s) => { said.push(s); return said.length === 1 ? `${front}\n${rows.map((r) => r.join("\t")).join("\n")}\n` : answer; } }; };

test("one own game stays in front, the other own ones close from the back; the user's stay", async () => {
  const s = safari([[7, 2, "false", game(1)], [7, 3, "false", "https://www.geoguessr.com/game/theirs"], [7, 4, "false", game(2)], [7, 6, "true", game(3)], [9, 1, "true", game(4)]]);
  assert.equal(await reuseOwnGame("Safari", { script: s.script, own }), true);
  const did = s.said[1];
  assert.match(did, /set current tab of window id 7 to tab 6 /);
  assert.deepEqual([...did.matchAll(/close tab (\d+) of window id (\d+)/g)].map((m) => m[1] + "/" + m[2]), ["4/7", "2/7"]);
  assert.doesNotMatch(did, /theirs|own4/);
  assert.match(did, /if URL of tab 2 of window id 7 is "[^"]+own1" then close/, "looked at once more before it is closed");
});

test("no own game, another browser, a row that moved or a script that fails: nothing is taken", async () => {
  const none = safari([[7, 2, "true", "https://www.geoguessr.com/game/theirs"], [7, 3, "false", "https://www.geoguessr.com/duels/x"]]);
  assert.equal(await reuseOwnGame("Safari", { script: none.script, own }), false); assert.equal(none.said.length, 1);
  assert.equal(await reuseOwnGame("Google Chrome", { script: assert.fail, own }), false);
  assert.equal(await reuseOwnGame("Safari", { script: safari([[7, 2, "true", game(1)]], "moved").script, own }), false);
  assert.equal(await reuseOwnGame("Safari", { script: async () => { throw new Error("no"); }, own }), false);
});

test("only an address of GeoGuessr asks for it", async () => {
  let asked = 0; const x = { reuseOwnGame: async () => { asked++; return true; } };
  assert.equal(await oneTab(x, "Safari", "https://www.geoguessr.com/maps/world", "play"), true);
  assert.equal(await oneTab(x, "Safari", "https://example.com/", "open it"), false); assert.equal(asked, 1);
});
