import { test } from "node:test";
import assert from "node:assert/strict";
import { heardNames } from "../src/agent/plain-speech.js";

test("the Dock heard as the doc", () => {
  assert.equal(heardNames("show the doc all the time again"), "show the Dock all the time again");
  assert.equal(heardNames("hide the doc automatically"), "hide the Dock automatically");
  for (const s of ["show the doc about whales", "open the doc again", "keep the docs in one folder"]) assert.equal(heardNames(s), s);
});
