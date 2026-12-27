// "Play the number memory game until level three" from the words to the goal, through the real engine and the fixed rules, on a pretended page
// (src/agent/native-tools/play-game.js, src/agent/games/plan.js, src/fast/games/last.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "play-game-"));
process.env.OPENSKYDIVE_LOG_DIR = dir;
process.env.OPENSKYDIVE_GAMES = "1";
const { Engine } = await import("../src/engine.js");
const { guardInputs } = await import("../src/executor/guard.js");
const { rulesOf, withRules } = await import("../src/rules/index.js");
const { gamePlan, gamesOn } = await import("../src/agent/games/plan.js");
const { forgetGames, lastGame } = await import("../src/fast/games/last.js");
const { runPlayGame } = await import("../src/agent/native-tools/play-game.js");
const { NumberSite, PatternSite } = await import("./game-pages.js");

const GET = "Number Memory Test Online | Get-Tools";
/** The site behind a browser with the fixed rules around its inputs. */
function mac(site, title, { id = "com.apple.Safari", name = "Safari" } = {}) {
  const x = site.engine().x, probe = async (_a, n) => ({ bundle_id: id, bundle: id, role: "AXButton", labels: [String(site.els?.get(n) ?? "")], window: title, front: true });
  Object.assign(x, { frame: async () => null, page: async () => ({ title, url: "https://games.example/play?id=7731", loaded: true }), settled: async () => site.tree(), probe, typeTarget: async () => ({}), type: async (_a, t) => { if (site.state === "ask") site.entry += t; } });
  guardInputs(x, { notice: false });
  const engine = new Engine(x, {});
  return { rt: { engine, cfg: {} }, front: async () => ({ bundle: id, name }) };
}
/** What the scripted planner does with the sentence: the call, under the rules of the person's own words. */
async function say(words, m) {
  const plan = gamePlan(words);
  if (!plan) return null;
  const rules = rulesOf([words]), r = await withRules(rules, () => runPlayGame(plan.rounds[0][0].args, { rt: m.rt, front: m.front, agent: { said: [words] } }));
  return r.text;
}

test("from the sentence to the goal; the game is kept by its page, without a number, a score or an address", async () => {
  forgetGames();
  const site = new NumberSite({ first: 4, input: "pad" });
  assert.equal(await say("Play the number memory game until level three", mac(site, GET)), "ok: 3 numbers right, the last one 6 digits long; level 3 passed.");
  const file = readFileSync(join(dir, "games.json"), "utf8"), row = JSON.parse(file)[GET];
  assert.deepEqual({ ...row, at: 0 }, { game: "number", goal: { of: "level", n: 3 }, at: 0 }); assert.ok(!file.includes(site.number) && !file.includes("games.example"));
});

test("again: the same game, to the same goal, from the beginning, and its Submit button is no button that sends", async () => {
  const site = new NumberSite(), m = mac(site, GET);
  assert.match(await say("Play the number memory game until level two", m), /^ok: 2 numbers right/);
  assert.match(await say("Again", m), /^ok: 2 numbers right.*level 2 passed/);
  assert.match(await say("Once more, but to level three", m), /^ok: 3 numbers right.*level 3 passed/);
});

test("a lost game is played again, three times at most", async () => {
  let games = 0; const luck = new NumberSite({ fails: 2 }), show = luck.show.bind(luck); luck.show = () => { if (luck.level === 1 && ++games === 2) luck.o.fails = 0; show(); };
  assert.match(await say("Play the number memory test until level three", mac(luck, GET)), /level 3 passed\. It took 2 tries\.$/);
  const never = new NumberSite({ fails: 1 });
  assert.match(await say("Play the number memory test until level three", mac(never, GET)), /^error: lost at level 1/); assert.equal(never.lost, 3);
});

test("the number that stood there after losing comes again by chance", async () => {
  const site = new NumberSite({ fails: 1 }); const show = site.show.bind(site); let games = 0;
  site.show = () => { show(); if (site.level === 1) { site.number = "7"; if (++games === 2) site.o.fails = 0; } };
  assert.match(await say("Play the number memory test until level two", mac(site, GET)), /level 2 passed\. It took 2 tries\.$/);
});
test("a row of lights, and a page whose title says nothing is known after it was played there", async () => {
  const site = new PatternSite();
  assert.equal(await say("Play Simon until you've got a row of three right", mac(site, "Simon Game - Online & Free | Memozor")), "ok: Reached a row of 3: the last row right was 3 long; the page shows score 3.");
  const odd = new PatternSite(), m = mac(odd, "Blinky");
  assert.match(await say("Play this game until a row of three", m), /^error: the page in front \(“Blinky”\) is not known as that game/); assert.equal(odd.presses, 0);
  await m.rt.engine.plan({ app: "com.apple.Safari", steps: [{ play: "simon", until: "row 2" }] }); // the way Claude does it
  assert.equal(lastGame("Blinky").game, "pattern");
  assert.match(await say("Play this game until a row of three", m), /^ok: Reached a row of 3/);
});

test("not a browser, another page, nothing played yet: over to Claude, and nothing is pressed", async () => {
  const site = new NumberSite();
  assert.match(await say("Play the number memory game until level three", mac(site, GET, { id: "com.apple.Notes", name: "Notes" })), /^error: no game page is in front/);
  assert.match(await say("Play Simon until level three", mac(site, GET)), /^error: the page in front/); assert.deepEqual(site.presses, []);
  forgetGames(); assert.equal(gamePlan("Again"), null); assert.equal(gamePlan("Play some music"), null);
  assert.equal(gamesOn({ rt: { cfg: { agent: { games: false } } } }), false); assert.equal(gamesOn({ rt: { cfg: {} } }), true);
});
