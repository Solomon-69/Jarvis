import { test } from "node:test";
import assert from "node:assert/strict";
import { menuBar } from "../src/executor/native.js";

test("the weather in the menu bar is no box that stands in the way", () => {
  assert.equal(menuBar({ app: "com.apple.MenuBarAgent", buttons: ["Weather"] }), true);
  assert.equal(menuBar({ app: "com.apple.MenuBarAgent", kind: "banner" }), false);
  assert.equal(menuBar({ app: "com.apple.UserNotificationCenter", buttons: ["Allow"] }), false);
});
