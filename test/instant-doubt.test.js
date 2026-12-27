// Requests that look like a quick command but hold more go to the brain (src/agent/instant-doubt.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { instantPlan } from "../src/agent/instant.js";

const APPS = ["Dictionary", "Music", "Notes", "Safari", "Maps", "Pages"];
const find = (n) => APPS.find((a) => a.toLowerCase() === String(n).trim().toLowerCase()) ?? null;
const plan = (t) => instantPlan(t, { find, os: "darwin" });

test("a request that holds more than the quick command goes to the brain", () => {
  for (const t of ["Look up the word serendipity in the Dictionary app", "search for jazz in Music", "search my emails for the invoice",
    "remind me to buy milk every Monday at 9am", "remind me to call mum when I get home",
    "make a note called shopping with milk and eggs and share it with Anna", "write a note called Jarvis Test Invitation, asking Evo along, saying when it is, and telling him the food is safe for him", "make a note called Party, inviting my neighbours for Saturday", "in Notes, write a poem about snow", "google that", "create a reminder list called Shopping with milk and eggs",
    "create a folder called Trip on the desktop and move the photos into it", "rename the newest file in downloads to test"]) assert.equal(plan(t), null, t);
});

test("the plain ones stay quick", () => {
  for (const t of ["search for pasta recipes", "look up the height of the Eiffel tower", "remind me to buy milk tomorrow at 9am",
    "make a note saying milk and eggs", "create a folder called Trip on the desktop", "search for jazz in Safari", "create a reminder list called Shopping"]) assert.ok(plan(t), t);
});

test("the view just opened is closed, not the window behind it", () => {
  assert.deepEqual(plan("close that view").rounds.flat().map((c) => c.args), [{ do: "views", view: "close" }]);
});
