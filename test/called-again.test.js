// "Refresh this page" in the middle of a conversation was heard and left out (e18 to e21, 27 Dec 2026): src/agent/intent.js ON_A_MAC. The name itself: WakePhrase.swift.
import test from "node:test";
import assert from "node:assert/strict";
import { classifyIntent, plainlyMeant } from "../src/agent/intent.js";

test("what is said to a computer is a request", async () => {
  for (const t of ["Refresh this page.", "Reload this tab", "Refresh it", "Mute the Mac", "Undo that", "Shut this tab.", "Hide the window", "Skip this song", "Please reopen the last tab", "Minimise the window", "Load this page again.", "Raise the volume, please", "Zoom in", "Restart the Mac", "Minimise all the windows", "Reload the recipes tab", "Undo that, please", "Refresh this page and then close it"]) assert.ok(plainlyMeant(t), t);
  assert.equal((await classifyIntent(null, "Refresh this page.", {}, { strict: true })).instruction, true);
});
test("what is said in a room is not", () => {
  for (const t of ["Shut the door", "Shut the window", "Shut up", "Hide the presents from her", "Skip lunch with me", "Lower your voice", "Restart the washing machine", "Load the dishwasher", "The page was fresh", "Shut that bloody door and window", "Lower your voice, the music is too loud", "Zoom was fine",
    "Launch was delayed", "Duplicate keys are in the drawer", "Mute him", "Reload the dishwasher, would you", "Refresh my memory, when is Ivo coming?", "Export that to Germany he said", "Launch the boat on Sunday", "Because my sister is having lunch"]) assert.ok(!plainlyMeant(t), t);
});
test("“Again.” alone is meant right after an answer, and not much later or before any", () => {
  for (const t of ["Again.", "Once more", "And again, please", "Do that again."]) { assert.ok(plainlyMeant(t, { lastAnswer: "Level 7 passed.", sinceLast: 9000 }), t); assert.ok(!plainlyMeant(t, { lastAnswer: "Level 7 passed.", sinceLast: 300000 }), t); assert.ok(!plainlyMeant(t, {}), t); }
  assert.ok(!plainlyMeant("Not again", { lastAnswer: "Done.", sinceLast: 9000 }));
});
