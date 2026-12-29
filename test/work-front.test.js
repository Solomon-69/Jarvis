import test from "node:test";
import assert from "node:assert/strict";
import { NOTICES, JXA } from "../src/executor/pen-jxa.js";

test("a system notice is not the app in front, a password box and Finder are what they are", () => {
  for (const b of ["com.apple.UserNotificationCenter", "com.apple.notificationcenterui"]) assert.ok(NOTICES.test(b));
  for (const b of ["com.apple.SecurityAgent", "com.apple.finder", "com.apple.Safari", ""]) assert.ok(!NOTICES.test(b));
});
test("the script carries the rule and is whole JavaScript", () => {
  assert.ok(JXA.includes("function work()") && JXA.includes(String(NOTICES)));
  assert.doesNotThrow(() => new Function(JXA));
});
