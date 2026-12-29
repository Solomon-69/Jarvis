import test from "node:test";
import assert from "node:assert/strict";
import { readLine } from "../src/fast/slim.js";
import { findNamed, namedTargets } from "../src/fast/targets.js";

const FORM = 'Window: "Mooring", App: Safari.\n0 standard window Mooring\n\t1 html content\n\t\t2 text field Boat name\n\t\t3 number field Nights\n\t\t4 email field Your email\n\t\t5 button Check';

test("the typed fields of a web form are fields", () => {
  assert.deepEqual([readLine("\t\t3 number field Nights").role, readLine("\t\t3 number field Nights").name], ["number field", "Nights"]);
  assert.equal(findNamed(FORM, "Nights", { field: true }).n, 3);
  assert.equal(findNamed(FORM, "Your email", { field: true }).n, 4);
});

test("a name is given up on once the screen is still, and waited for while the page loads", async () => {
  let t = 0;
  const look = (tree) => { t = 0; return namedTargets({ ax: async () => tree(t) }, "Safari", { now: () => t, sleep: async (ms) => { t += ms; } })("Pay"); };
  await assert.rejects(look(() => FORM), /stopped changing/);
  assert.ok(t < 1100, String(t));
  assert.equal(await look((at) => (at < 3000 ? `${FORM}\n\t\t6 progress indicator` : `${FORM}\n\t\t7 button Pay`)), 7);
});

test("a window or page is never clicked by the name it shares with its tab", async () => {
  const { findNamed: find } = await import("../src/fast/targets.js"), name = "(362) - me@school.net - Mail";
  const page = `0 standard window ${name}, ID: w\n\t1 html content Description: ${name}\n\t\t2 row A letter`;
  assert.equal(find(`${page}\n\t3 tab ${name}`, name).n, 3);
  const only = find(page, name); assert.equal(only.n, undefined); assert.equal(only.whole, true);
});
