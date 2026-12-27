// The number memory game is played by one step until its goal, on pages that are built differently (src/fast/games/number.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fastStep } from "../src/fast/steps.js";
import { goalOf } from "../src/fast/games/goal.js";
import { NumberSite } from "./game-pages.js";

const said = [], opts = (o) => ({ target: async (t) => t, on: async (...a) => { said.push(a.at(-1)); }, ...o });
const play = (site, until, more) => fastStep(site.engine(), "Safari", { play: "number", ...(until && { until }), ...more }, opts());

/** [what is special about the page, its parts, the goal, the level that is up in the end, what is answered] */
const SITES = [
  ["a field, a button Submit, NEXT", {}, "level 5", 5, /^5 numbers right, the last one 5 digits long; level 5 passed$/],
  ["a field and no button: Return", { submit: null }, "level 3", 3, /level 3 passed/],
  ["a number pad with names", { input: "pad" }, "level 4", 4, /level 4 passed/],
  ["a pad whose last button has no name, three digits first, the digits shown again (get-tools.com)", { input: "signs", first: 3, start: "Start Challenge", next: "Next Level", reveal: true }, "level 4", 4, /the last one 6 digits long; level 4 passed/],
  ["the next number comes by itself", { next: null }, "level 4", 4, /level 4 passed/],
  ["3, 2, 1 before each number", { countdown: true }, "level 3", 3, /level 3 passed/],
  ["a countdown beside the number, and the field is always there", { beside: true, always: true, first: 4 }, "level 3", 3, /level 3 passed/],
  ["each digit in a box of its own", { boxes: true, first: 4 }, "level 3", 3, /level 3 passed/],
  ["digits in groups of three", { group: true, first: 5 }, "row 7", 3, /the last one 7 digits long/],
  ["the level in two parts", { level: (n) => ["Level", String(n)] }, "level 3", 3, /level 3 passed/],
  ["no level on the page: right numbers count", { level: null }, "level 4", 4, /^4 numbers right.*shows no level$/],
  ["it is lost already: Try again, then a start page", { state: "lost", home: true }, "level 2", 2, /level 2 passed/],
  ["another form and a banner with buttons of the same names above the game", { others: true }, "level 3", 3, /level 3 passed/],
  ["French words", { start: "Commencer", next: "Niveau suivant", right: "Juste !", wrong: "Faux !", again: "Réessayer", level: (n) => `Niveau ${n}` }, "level 3", 3, /level 3 passed/],
];
for (const [what, o, until, level, answer] of SITES) test(`played to the goal: ${what}`, { timeout: 20_000 }, async () => {
  const site = new NumberSite(o);
  if (o.state) site.number = "5";
  assert.match(await play(site, until), answer);
  assert.equal(site.level, level); assert.equal(site.state, "right", "nothing is pressed any more once the goal is reached"); assert.equal(site.lost, 0);
  assert.ok(!site.presses.some((p) => /^#(?:cookies|newsletter|share)/.test(p)), site.presses.join()); assert.ok(!site.presses.includes("Start Free Trial") && !site.presses.includes("Save score"));
});

test("a lost level is an error with a goal, and the end without one", async () => {
  await assert.rejects(() => play(new NumberSite({ fails: 3 }), "level 5"), /^Error: lost at level 3: 2 numbers right, the last one 2 digits long; level 2 passed$/);
  assert.match(await play(new NumberSite({ fails: 4 })), /^lost at level 4: 3 numbers right/);
});

test("again starts from the beginning, also when the next level waits", async () => {
  const site = new NumberSite();
  await play(site, "level 3"); assert.equal(site.state, "right");
  assert.match(await play(site, "level 4"), /^1 number right.*level 4 passed$/, "without again it goes on");
  assert.match(await play(site, "level 2", { again: true }), /^2 numbers right.*level 2 passed$/); assert.ok(site.did.includes("cmd+r"));
});

test("a number that is asked for already, and was not seen, is not guessed: the game begins anew", async () => {
  const site = new NumberSite(); site.show(); clearTimeout(site.t); site.state = "ask";
  assert.match(await play(site, "level 2"), /^2 numbers right/); assert.ok(site.did.includes("cmd+r")); assert.equal(site.answers, 2);
});

test("what is not understood goes to Claude with the reason", { timeout: 40_000 }, async () => {
  const picture = new NumberSite(); const tree = picture.tree.bind(picture); picture.tree = () => tree().replace(new RegExp(`\\n[^\\n]*text ${picture.number}(?=\\n)`), "");
  await assert.rejects(() => play(picture, "level 3"), /none could be read in the words of the page: look at the page/);
  await assert.rejects(() => play(new NumberSite({ start: "Let us see" }), "level 3"), /nothing there says start/);
  const mute = new NumberSite({ right: "…", next: null }); mute.submit = function () { this.go("silent"); };
  await assert.rejects(() => play(mute, "level 3"), /does not say whether it was right/);
  await assert.rejects(() => play(new NumberSite({ visitors: 480_211_309 }), "level 3"), /not certain which of the numbers/);
  const deaf = new NumberSite(); const e = deaf.engine(); e.typeText = async () => {};
  await assert.rejects(() => fastStep(e, "Safari", { play: "number", until: "level 2" }, opts()), /the field took no typing/);
});

test("the numbers are told to nobody, a stop ends it, and the goal has to be clear", async () => {
  const site = new NumberSite({ first: 6 }); said.length = 0;
  assert.ok(!(await play(site, "level 2")).includes(site.number)); assert.ok(!said.join(" ").match(/\d{4}/), said.join(" "));
  const stop = new AbortController(), other = new NumberSite({ showMs: 5000 }), p = fastStep(other.engine(), "Safari", { play: "number", until: "level 2" }, opts({ signal: stop.signal }));
  setTimeout(() => stop.abort(), 80); await assert.rejects(() => p, /interrupted/); assert.equal(other.answers, 0);
  assert.deepEqual([goalOf("level 8"), goalOf("a row of 8"), goalOf({ score: 15 }), goalOf("8 digits"), goalOf(undefined)], [{ of: "level", n: 8 }, { of: "row", n: 8 }, { of: "score", n: 15 }, { of: "row", n: 8 }, null]);
  assert.throws(() => goalOf("very far"), /not understood/); assert.throws(() => goalOf("level 0"), /not understood/);
});
