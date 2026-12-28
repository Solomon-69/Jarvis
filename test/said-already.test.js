// The same sentence heard twice is one request (28 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { saidAlready, saysMore } from "../src/agent/next.js";

test("the running request heard once more is no next task", () => {
  const doing = "Please find out online when Edinburgh Zoo and the camera obscura are open. Then make a page.";
  assert.equal(saidAlready("Please find out online when Edinburgh Zoo and the Camera Obscura are open", doing), true);
  assert.equal(saidAlready("Then make a page.", doing), false, "short words may be meant again");
  assert.equal(saidAlready("Please find out online when Edinburgh Castle is open", doing), false);
});

test("the running request with more behind it goes on with the same task", () => {
  const doing = "Please find out online when Edinburgh Zoo and the camera obscura are open.";
  assert.equal(saysMore("Please find out online when Edinburgh Zoo and the Camera Obscura are open. And what a ticket costs for an adult?", doing), true);
  assert.equal(saysMore(doing, doing), false);
  assert.equal(saysMore("Open Safari and look for a hotel", "Open Safari"), false, "a short beginning may be another task");
});
