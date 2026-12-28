// What was said before a request, and asked for nothing, is known to it (28 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Remark } from "../src/agent/remark.js";

test("the sentence before goes with the next request, once, and not after half a minute", () => {
  let t = 0; const r = new Remark({ now: () => t });
  r.hear("We arrive at Waverley station at ten."); r.hear("Mm hm."); t = 8000;
  const c = r.into({ live: () => "Maps is open." });
  assert.match(c.live(), /Maps is open\.\n.*Waverley station/s); assert.equal(r.into(undefined), undefined);
  r.hear("We have two suitcases with us."); t += 31_000; assert.deepEqual(r.into({ a: 1 }), { a: 1 });
});
