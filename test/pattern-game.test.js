// A row of lights is repeated until the goal, and not once more; the page itself says when that is (src/fast/games/keeper.js, pattern.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fastStep } from "../src/fast/steps.js";
import { findBoard } from "../src/fast/games/pattern.js";
import { gamePage } from "../src/fast/games/page.js";
import { PatternSite } from "./game-pages.js";

const opts = { target: async (t) => t, on: async () => {} }, area = [0, 0, 600, 600];
const watched = (site, until) => { site.begin(); return fastStep(site.engine(), "Safari", { watch: area, press: true, until }, opts); };
const sum = (n) => (n * (n + 1)) / 2;

test("watch stops at the goal: a row of four, with a score on the page (memozor.com)", async () => {
  const site = new PatternSite();
  assert.match(await watched(site, "row 4"), /^reached a row of 4: the last row right was 4 long; the page shows score 4$/); assert.equal(site.presses, sum(4));
});
test("a level: passed when the page goes on to the next one", async () => {
  const site = new PatternSite({ score: null, level: (n) => `Level: ${n}` });
  assert.match(await watched(site, "level 3"), /^reached level 3: .*shows level 4$/); assert.equal(site.presses, sum(3));
});
test("a score, and a game that begins with three lights", async () => {
  const site = new PatternSite({ first: 3 });
  assert.match(await watched(site, "score 2"), /^reached score 2: the last row right was 4 long/); assert.equal(site.presses, 7);
});
test("nothing is counted on the page: the next, longer row proves that the last one was right", async () => {
  const site = new PatternSite({ score: null });
  assert.match(await watched(site, "row 3"), /^reached a row of 3: .*no level and no score/); assert.equal(site.presses, sum(3)); assert.equal(site.looks, 4);
});
test("a lost game is an error at once; a rule that speaks of mistakes is not taken for one", async () => {
  const site = new PatternSite({ fails: 3 }); let ended = 0;
  site.begin(); const e = site.engine(), press = site.press.bind(site); site.press = (p) => { press(p); if (site.state === "lost") ended ||= Date.now(); };
  await assert.rejects(() => fastStep(e, "Safari", { watch: area, press: true, until: "row 5" }, opts), /^Error: lost before a row of 5: the page did not take the row of 3 as right; the page shows score 2$/);
  assert.ok(Date.now() - ended < 1300, `${Date.now() - ended} ms`);
});
test("no score on the page although one was asked for: said so, with another way", async () => {
  await assert.rejects(() => watched(new PatternSite({ score: null }), "score 9"), /no score that can be read: say until "row 8"/);
});
test("from the start button on: the board is found by what it is, in pixels of the last picture", async () => {
  const site = new PatternSite();
  assert.match(await fastStep(site.engine(), "Safari", { play: "simon", until: "row 3" }, opts), /^reached a row of 3/); assert.deepEqual(site.area, [120, 320, 1000, 960]);
  const bare = new PatternSite({ image: false, score: null, level: (n) => `Level ${n}`, start: "Start", role: "button" });
  assert.match(await fastStep(bare.engine(), "Safari", { play: "sequence memory", until: "level 2" }, opts), /^reached level 2/); assert.deepEqual(bare.area, [0, 300, 1200, 1100]);
});
test("a board that goes on below the window is scrolled into view first", async () => {
  const site = new PatternSite({ low: 240 });
  assert.match(await fastStep(site.engine(), "Safari", { play: "simon", until: "row 2" }, opts), /^reached a row of 2/);
  assert.equal(Math.round(site.scrolled), 96); assert.deepEqual(site.area, [120, 608, 1000, 960]); // 80 points were hidden
});
test("a board that is cut off, or no place for one, goes to Claude before anything is pressed", async () => {
  const cut = new PatternSite({ cut: true }); const e = cut.engine(); cut.begin = () => { cut.state = "play"; cut.shown = true; };
  await assert.rejects(() => fastStep(e, "Safari", { play: "pattern", until: "row 3" }, opts), /board of the game is not certain: take a picture, scroll/); assert.equal(cut.presses, 0);
  assert.equal(await findBoard(gamePage("0 standard window A\n\t1 html content A\n\t\t2 text Hello"), { x: 0, y: 0, width: 600, height: 800 }, async () => null), null);
});
