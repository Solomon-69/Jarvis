// "When I ask it to calculate something, it just gives the answer. It never opens the Calculator" (Solomon, 29 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { instantPlan } from "../src/agent/instant.js";

const APPS = ["Calculator", "Notes", "Safari"], find = (n) => APPS.find((a) => a.toLowerCase() === String(n).trim().toLowerCase()) ?? null;
const plan = (t) => instantPlan(t, { find, os: "darwin" });

test("a sum gets its answer at once, without a model and without an app", () => {
  for (const [said, value] of [["calculate 12 times 14", "168"], ["Work out 250 divided by 8", "31.25"], ["what's 15 percent of 80", "12"], ["What is 15% of 80?", "12"], ["how much is 19.99 times 3", "59.97"],
    ["can you calculate 7 times 8 for me", "56"], ["please work out 1200 minus 345", "855"], ["Hey Jarvis, what's 9 times 9?", "81"], ["tell me what 45 plus 67 is", "112"], ["what does 6 times 7 make", "42"],
    ["what's the sum of 14 and 28", "42"], ["what is 5 squared", "25"], ["could you tell me how much 17 times 23 is", "391"], ["what is half of 250", "125"], ["calculate 20% off 60", "48"],
    ["work out what 15 percent of 80 is", "12"], ["quick sum: 14 times 3", "42"], ["12 plus 30", "42"]]) {
    const p = plan(said);
    assert.ok(p, said); assert.deepEqual(p.rounds, [], said); assert.ok(p.check([]).text.endsWith(` = ${value}.`), `${said}: ${p.check([]).text}`);
  }
});
test("the Calculator opens when it is asked for by name, and other questions are no sums", () => {
  for (const t of ["open the calculator", "Open Calculator", "launch the calculator"]) assert.deepEqual(plan(t).rounds.flat().map((c) => [c.name, c.args.app]), [["open_app", "Calculator"]], t);
  assert.equal(plan("calculate 12 times 14 in Calculator").rounds[0][0].args.app, "Calculator");
  for (const t of ["what is half of my budget", "tell me what 45 is", "what does 6 make", "work out what the zoo costs", "what is 20% off the price"]) assert.equal(plan(t), null, t);
});
test("the model is not told to show a sum in the Calculator first", () => {
  const s = readFileSync(new URL("../src/channel/instructions.js", import.meta.url), "utf8");
  assert.doesNotMatch(s, /asks for a value \(a sum/); assert.doesNotMatch(s, /only once the calculator's display/); assert.match(s, /never open Calculator for a sum/i);
});
