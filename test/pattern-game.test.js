// A row of lights is repeated until the goal, and not once more; the page itself says when that is (src/fast/games/keeper.js, pattern.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fastStep } from "../src/fast/steps.js";
import { begins, findBoard } from "../src/fast/games/pattern.js";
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
  assert.equal(Math.round(site.scrolled), 290); assert.deepEqual(site.area, [120, 220, 1000, 960]); // close under the bars, clear of a banner at the bottom
});
test("a board that is cut off, or no place for one, goes to Claude before anything is pressed", async () => {
  const cut = new PatternSite({ cut: true }); const e = cut.engine(); cut.begin = () => { cut.state = "play"; cut.shown = true; };
  await assert.rejects(() => fastStep(e, "Safari", { play: "pattern", until: "row 3" }, opts), /board of the game is not certain: take a picture, scroll/); assert.equal(cut.presses, 0);
  assert.equal(await findBoard(gamePage("0 standard window A\n\t1 html content A\n\t\t2 text Hello"), { x: 0, y: 0, width: 600, height: 800 }, async () => null), null);
});
const plays = (site, until = "row 2") => fastStep(site.engine(), "Safari", { play: "simon", until }, opts);
test("memozor.com, 27 Dec 2026: the page moves by a part of itself, and the board still comes into view before the start is pressed", async () => {
  for (const low of [240, 620]) {
    const site = new PatternSite({ low, range: 6500, turn: true });
    assert.match(await plays(site), /^reached a row of 2/); assert.equal(site.starts, 1); assert.equal(site.reloads, 0);
    const top = site.area[1] / 2; assert.ok(top >= 52 && top + 480 <= 800, `the board is at ${top}`);
  }
});
test("begun before and waiting for its player, or a press that was not taken: started again by itself", async () => {
  const waits = new PatternSite({ turn: true }); waits.begin(); waits.shown = true;
  assert.match(await plays(waits), /^reached a row of 2/); assert.equal(waits.reloads, 1); assert.equal(waits.starts, 3); // pressed, once more, and on the new page
  const deaf = new PatternSite({ deaf: 1 }); assert.match(await plays(deaf), /^reached a row of 2/); assert.equal(deaf.starts, 2); assert.equal(deaf.reloads, 0);
  const never = new PatternSite({ deaf: 99, title: "Lights" }); await assert.rejects(() => plays(never), /nothing lit up within 3 s; the page shows score 0: look at it \(started again, also after loading the page anew\)/); assert.equal(never.starts, 3); assert.equal(never.reloads, 1);
  const after = new PatternSite({ turn: true, title: "Lights" }); assert.match(await plays(after), /^reached/); assert.equal(after.reloads, 1); // the one before was left waiting: a new page at once
  assert.equal(after.starts, 1);
});
test("a board higher than the window: the page is made smaller, and has its size again afterwards, also when the game is lost", async () => {
  for (const [o, ends] of [[{}, /^reached/], [{ fails: 1 }, /lost before/]]) {
    const site = new PatternSite({ tall: 1000, ...o }); let least = 0; const e = site.engine(), key = e.x.key; e.x.key = async (a, k) => { await key(a, k); least = Math.max(least, site.zoom); };
    assert.match(await fastStep(e, "Safari", { play: "simon", until: "row 2" }, opts).catch((x) => x.message), ends); assert.equal(least, 3); assert.equal(site.zoom, 0);
  }
});
test("an advertisement that says Play is never pressed, nor Continue under a question about cookies", async () => {
  const site = new PatternSite({ ad: true }); assert.match(await plays(site), /^reached a row of 2/); assert.equal(site.starts, 1);
  const over = new PatternSite({ ad: "over" }); await assert.rejects(() => plays(over), /an advertisement lies over the start button/); assert.equal(over.starts, 0);
  const page = gamePage(["0 standard window A", "\t1 html content A", "\t\t2 text We and our partners use cookies to store and read personal data", "\t\t3 button Continue", "\t\t4 text Score: 0", "\t\t5 button Start"].join("\n"));
  assert.equal(begins(page).text, "Start");
});
test("the round is over and the start page is there again, or another page: ended within 2 s, nothing pressed there, and told how far it came", async () => {
  for (const [o, step, why] of [
    [{}, { watch: area, press: true, times: 21 }, /^the game is over, the page shows “Start”: 2 rounds answered, the last row 2 long; the page shows score [12]$/],
    [{ other: true }, { watch: area, press: true, times: 21 }, /^the game is over, another page is there: 2 rounds answered/],
    [{}, { watch: area, press: true, until: "row 8" }, /the page shows “Start”: 2 rounds answered/],
    [{}, { play: "simon", until: "row 8" }, /the page shows “Start”: 2 rounds answered/]]) {
    const site = new PatternSite({ home: 2, ...o }); if (step.watch) site.begin();
    await assert.rejects(() => fastStep(site.engine(), "Safari", step, opts), (e) => { assert.match(e.message, why); return true; });
    assert.ok(Date.now() - site.homeAt < 2000, `${Date.now() - site.homeAt} ms`); assert.equal(site.stray ?? 0, 0); assert.equal(site.presses, 3);
  }
});
test("an icon that pulses on a start page is no pattern; what lies outside the board is never pressed", async () => {
  const site = new PatternSite(); site.state = "home"; await assert.rejects(() => fastStep(site.engine(), "Safari", { watch: area, press: true, times: 21 }, opts), /only one thing pulses there, and the page shows “Start”: start the game first/); assert.equal(site.stray ?? 0, 0);
  const away = new PatternSite({ outside: [650, 90] }); away.begin(); await assert.rejects(() => fastStep(away.engine(), "Safari", { watch: area, press: true, times: 3 }, opts), /outside the board: nothing was pressed/); assert.equal(away.presses, 0);
});
