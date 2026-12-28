// The end of a page in Apple's writing apps is cmd+Down (28 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ownKey } from "../src/fast/own-keys.js";

test("cmd+end goes to the end of the page in TextEdit, and stays what it is in Word", () => {
  assert.deepEqual(ownKey({ key: "cmd+end" }, "TextEdit"), { key: "cmd+down" });
  assert.deepEqual(ownKey({ key: "shift+cmd+home", repeat: 1 }, "Notes"), { key: "shift+cmd+up", repeat: 1 });
  assert.deepEqual(ownKey({ key: "ctrl+end" }, "TextEdit"), { key: "cmd+down" });
  assert.deepEqual(ownKey({ key: "cmd+end" }, "Microsoft Word"), { key: "cmd+end" });
  assert.deepEqual(ownKey({ key: "end" }, "TextEdit"), { key: "end" });
  assert.deepEqual(ownKey({ type: "end" }, "TextEdit"), { type: "end" });
});
