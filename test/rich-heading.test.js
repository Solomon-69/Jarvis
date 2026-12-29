import test from "node:test";
import assert from "node:assert/strict";
import { fromMarks, isPage } from "../src/agent/native-tools/rich-text.js";

test("a page with a heading and no table shows no mark", () => {
  const page = fromMarks("# Otter Facts\n\n1. They hold paws.\n\n2. They use stones.", { heading: true });
  assert.ok(isPage(page));
  assert.match(page, /<h1>Otter Facts<\/h1>/);
  assert.doesNotMatch(page, /#/);
  assert.match(page, /1\. They hold paws\./);
  assert.equal(fromMarks("Plain words, #1 of them."), "Plain words, #1 of them.");
});
