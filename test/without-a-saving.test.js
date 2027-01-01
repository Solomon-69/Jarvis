import { test } from "node:test";
import assert from "node:assert/strict";
import { judgePress } from "../src/rules/judge.js";

const at = (said) => judgePress({ labels: ["Delete"], role: "AXButton", bundle: "com.apple.numbers", window: "Fruit Prices", dialog: "You can choose to save your changes, or delete this document immediately. You can’t undo this action." }, [said])?.rule ?? null;
test("close it without, uh, saving: heard as without a saving", () => {
  assert.equal(at("Close it without a saving."), null);
  assert.equal(at("close that without saving"), null);
  assert.equal(at("close it"), "destroy");
  assert.equal(at("close it but not before saving"), "destroy");
});
