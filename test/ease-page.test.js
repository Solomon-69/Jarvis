import { test } from "node:test";
import assert from "node:assert/strict";
import { judgePress } from "../src/rules/judge.js";
import { instantPlan } from "../src/agent/instant.js";

const at = (label, said, role = "AXButton", window = "Accessibility") => judgePress({ labels: [label], role, bundle: "com.apple.systempreferences", window }, [said])?.rule ?? null;
test("the pointer's page opens when the user spoke of the pointer", () => {
  assert.equal(at("Display", "make the mouse pointer a bit bigger"), null);
  assert.equal(at("Motion", "turn on reduce motion"), null);
});
test("the page that lets apps steer the Mac stays guarded, and so does everything nobody asked for", () => {
  assert.equal(at("Terminal", "make the mouse pointer a bit bigger"), "security");
  assert.equal(at("Display", "make the mouse pointer a bit bigger", "AXCheckBox"), "security");
  assert.equal(at("Display", "write a poem"), "security");
  assert.equal(at("Display", "make the mouse pointer a bit bigger", "AXButton", "Privacy & Security"), "security");
});
test("a change is not done by opening a page", () => {
  for (const s of ["Make the mouse pointer bigger", "turn on reduce motion", "increase contrast"]) assert.equal(instantPlan(s, { os: "darwin", find: () => null }), null, s);
});
