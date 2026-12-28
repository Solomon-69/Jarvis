import { test } from "node:test";
import assert from "node:assert/strict";
import { teaches } from "../src/agent/thread.js";

test("teaching begins only when they want to do it themselves, not when they ask for a way or a fact", () => {
  for (const s of ["Teach me how to make a chart in Numbers", "Show me how to make a mail rule", "show me how I can change the wallpaper", "Can you show me how?", "Walk me through sharing my screen", "Show me how to get rid of the notifications", "Show me how do I add a second page", "Montre-moi comment faire un tableau"]) assert.equal(teaches(s), true, s);
  for (const s of ["Open Maps and show me how to get from the station to the zoo", "Show me how far it is to Bonn", "show me how we get there on foot", "Show me how I can get to the airport", "Show me how much I spent in May", "show me how it looks", "Show me how fast you are", "Make the table and show me how the two windows look side by side", "Montre-moi comment aller à la gare"]) assert.equal(teaches(s), false, s);
});
