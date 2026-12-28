// How the screen is left after a task (src/agent/leave-tidy.js): the pages it only read go, the ones the user asked for stay.
import test from "node:test";
import assert from "node:assert/strict";
import { leaveTidy, pagesAfter } from "../src/agent/leave-tidy.js";
import { Tidy } from "../src/agent/tidy.js";

test("what becomes of the pages: Claude's word first, then the user's, then where the work ended", () => {
  const T = [
    [{ pages: "close", words: "open the page about otters", front: "Safari" }, "close"], [{ pages: "keep", words: "find the prices", front: "TextEdit" }, "keep"],
    [{ words: "Find out when the zoo is open and make a page in TextEdit with a table", front: "TextEdit" }, "close"], [{ words: "look up the height of K2 and put it in a note", front: "Notes" }, "close"],
    [{ words: "open the articles about otters and put a summary in a note", front: "Notes" }, "keep"], [{ words: "show me the website of the museum and write its phone number down", front: "TextEdit" }, "keep"],
    [{ words: "look at bbc.com and note the first headline", front: "Notes" }, "keep"], [{ words: "leave the tabs open", front: "TextEdit" }, "keep"],
    [{ words: "how high is K2", front: "Safari" }, null], [{ words: "find me a recipe for scones", front: "Google Chrome" }, null],
  ];
  for (const [a, want] of T) assert.equal(pagesAfter(a), want, JSON.stringify(a));
});
test("closes only what belongs to this task, and can be switched off", async () => {
  const asked = [], book = { closeRead: async (o) => { asked.push(o); return ["a page"]; } }, run = (rt = {}) => ({ rt, stats: { started: 5000 }, said: ["find the prices and make a table in TextEdit"] }), front = async () => ({ name: "TextEdit" });
  assert.deepEqual(await leaveTidy(run(), {}, { front, book, tidy: null }), ["a page"]); assert.deepEqual(asked, [{ from: 5000, shown: false }]);
  assert.deepEqual(await leaveTidy(run({ cfg: { agent: { leaveTidy: false } } }), {}, { front, book, tidy: null }), []);
  await leaveTidy(run(), { pages: "keep" }, { front, book, tidy: null }); assert.equal(asked.length, 1);
  const web = async () => ({ name: "Safari" }), say = (w) => ({ ...run(), said: [w] });
  await leaveTidy(say("show me the page with the zoo's prices"), {}, { front: web, book, tidy: null }); assert.deepEqual(asked.at(-1), { from: 5000, shown: true, searches: true });
  await leaveTidy(say("google the zoo and the castle"), {}, { front: web, book, tidy: null }); await leaveTidy(say("how high is K2"), { pages: "keep" }, { front: web, book, tidy: null }); assert.equal(asked.length, 2);
});
test("two windows beside each other are put there again only when another app came over them since", async () => {
  let t = 1000; const ops = [], tidy = new Tidy({ op: async (_n, a) => { ops.push(a.apps); return { left: {}, placed: {} }; }, now: () => t, wait: async (ms) => { t += ms; } });
  await tidy.pair("Safari", "TextEdit"); t += 100;
  assert.equal(await tidy.again(0), null, "nothing came since");
  tidy.opened("Preview", "open the PDF"); await tidy.last; ops.length = 0;
  await tidy.again(0); assert.deepEqual(ops, [["Safari", "TextEdit"]]);
  tidy.opened("Preview", "open the PDF"); await tidy.last; ops.length = 0;
  t += 5000; assert.equal(await tidy.again(t), null, "a pair of an earlier task is left alone");
});
