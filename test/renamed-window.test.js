// A page whose name changed since Jarvis last named it is still found, and nothing else is taken for it (src/agent/desk/find.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { called, onScreen, openNames } from "../src/agent/desk/find.js";

const mac = (list) => ({ op: async (what) => (what === "opened" ? { windows: list.map(([app, title, id]) => ({ app, title, id, seen: true })), front: "TextEdit", apps: [] } : { windows: [] }) });
const look = async (list) => (await onScreen(mac(list))).list;

test("the same window under its new name", async () => {
  await look([["TextEdit", "Birthday Party Invitation 4", 41], ["TextEdit", "Untitled 12", 42]]);
  const now = await look([["TextEdit", "Untitled 12", 42], ["TextEdit", "Birthday Party Invitation 6", 41], ["TextEdit", "Untitled 11", 40]]);
  assert.equal(called("Birthday Party Invitation 4", now).id, 41);
  assert.equal(openNames(now), "“Untitled 12”, “Birthday Party Invitation 6”, “Untitled 11”");
});
test("a name that is only alike is not it", async () => {
  const now = await look([["TextEdit", "Chapter 6", 51]]);
  assert.equal(called("Chapter 4", now), null);
});
test("a name that two windows had, or whose window is gone, says nothing", async () => {
  await look([["Notes", "Lisbon trip", 61], ["TextEdit", "Lisbon trip", 62], ["TextEdit", "Porto trip", 63]]);
  const now = await look([["Notes", "Budget", 61], ["TextEdit", "Rent", 62]]);
  assert.equal(called("Lisbon trip", now), null); assert.equal(called("Porto trip", now), null);
});
