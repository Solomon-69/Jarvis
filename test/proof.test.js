// "I deleted the text, the box is now empty" was said while the text stood there (26 Dec 2026): a claim needs the screen behind it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { claimsDone } from "../src/agent/delegate-verdict.js";
import { doubtLine, Proof } from "../src/agent/proof.js";

const stuck = { ok: true, unsure: true, app: "Claude", hard: true, line: "step 3 did nothing: pressed (the text box still holds the same 271 characters)", seen: "A" };

test("a claim about a step that did nothing is sent back once, then ends as not done", () => {
  const p = new Proof(); p.steps(stuck);
  assert.match(p.against(true).ask, /still holds the same 271 characters/);
  assert.match(p.against(true).not, /still holds/);
});
test("looking at the same screen is no proof; another screen or a step that worked is", () => {
  const p = new Proof(); p.steps(stuck); p.tool("observe", {}, "A");
  assert.ok(p.against(true).ask);
  p.tool("observe", {}, "B"); assert.equal(p.against(true), null);
  p.steps(stuck); p.steps({ ok: true, unsure: false }); assert.equal(p.against(true), null);
  p.steps(stuck); p.tool("mac", {}); assert.equal(p.against(true), null);
  p.steps(stuck); p.tool("mac", { isError: true }); assert.ok(p.against(true));
});
test("confirmed steps and honest answers pass at once", () => {
  const p = new Proof(); assert.equal(p.against(true), null);
  p.steps(stuck); assert.equal(p.against(claimsDone("Not done: the text is still there.", undefined)), null);
  assert.equal(claimsDone("I couldn't delete it.", undefined), false);
  assert.equal(claimsDone("I deleted the text.", undefined), true);
});
test("only maybe: one look is enough", () => {
  const p = new Proof(); p.steps({ ok: true, unsure: true, app: "Chess", line: "not certain", seen: "A" });
  p.tool("observe", {}, "A"); assert.equal(p.against(true), null);
});
test("the line that tells what went wrong", () => assert.match(doubtLine(["step 1 done: x", "step 2 failed: no box"], "stopped"), /no box/));
