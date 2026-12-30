// The tab of a game Jarvis started is told by its address, and only that one is reused or closed (30 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { reuseOwnGame } from "../src/agent/geoguessr/own-tabs.js";
import { oneTab } from "../src/agent/one-tab.js";

const game = (n) => `https://www.geoguessr.com/game/own${n}`, theirs = "https://www.geoguessr.com/game/theirs", own = (u) => /\/game\/own/.test(u);
const safari = (row) => { const said = []; return { said, script: async (s) => { said.push(s); return /get URL of tabs/.test(s) ? row.join(", ") : ""; } }; };

test("a game of its own in front: the map goes there at once, the older own ones close by their address, the user's stay", async () => {
  const s = safari(["favorites://", game(1), theirs, game(2), game(3), "https://www.geoguessr.com/duels/x"]);
  assert.equal(await reuseOwnGame("Safari", game(3), { script: s.script, own }), true); await reuseOwnGame.closing;
  assert.deepEqual([...s.said[1].matchAll(/close \(tabs of front window whose URL is "([^"]+)"\)/g)].map((m) => m[1]), [game(1), game(2)]);
  assert.equal(s.said.length, 2);
});

test("another page in front: the last own game comes to the front first", async () => {
  const s = safari([game(1), theirs, game(2), "https://mail.google.com/"]);
  assert.equal(await reuseOwnGame("Safari", "https://mail.google.com/", { script: s.script, own }), true); await reuseOwnGame.closing;
  assert.match(s.said[1], /set current tab .*own2/); assert.match(s.said[2], /close .*own1/); assert.doesNotMatch(s.said.join(), /theirs"\)|mail\.google/);
});

test("no own game, another browser or a script that fails: nothing is taken, nothing closes", async () => {
  const none = safari([theirs, "https://www.geoguessr.com/duels/x"]);
  assert.equal(await reuseOwnGame("Safari", theirs, { script: none.script, own }), false); assert.equal(none.said.length, 1);
  assert.equal(await reuseOwnGame("Google Chrome", game(1), { script: assert.fail, own }), false);
  assert.equal(await reuseOwnGame("Safari", theirs, { script: async () => { throw new Error("no"); }, own }), false);
});

test("only an address of GeoGuessr asks for it", async () => {
  let asked = 0; const x = { reuseOwnGame: async () => { asked++; return true; } };
  assert.equal(await oneTab(x, "Safari", "https://www.geoguessr.com/maps/world", "play"), true);
  assert.equal(await oneTab(x, "Safari", "https://example.com/", "open it"), false); assert.equal(asked, 1);
});
