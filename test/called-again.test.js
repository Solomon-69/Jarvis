// "Hey Jarvis, refresh this page" in the middle of a conversation was heard and left out (e18 and e19, 27 Dec 2026): src/agent/intent.js callsIt, ON_A_MAC.
import test from "node:test";
import assert from "node:assert/strict";
import { callsIt, classifyIntent, plainlyMeant } from "../src/agent/intent.js";

test("its name again: meant, whatever verb follows", () => {
  for (const t of ["Hey Jarvis. Refresh this page.", "Hey Jarvis. Go to the music tap.", "Hey Jarvis. Load this page again.", "Jarvis, louder please", "Okay Jarvis, the other one", "No, hey Jarvis, not that one", "Um, Jarvis: next song"]) assert.ok(callsIt(t), t);
});
test("about it, or only the name", () => {
  for (const t of ["Jarvis is quick today", "I told Jarvis to do it", "Hey Jarvis", "Hey Jarvis.", "Have you seen what Jarvis does?", "Refresh this page.", "Hey, did you ask Jarvis about it?"]) assert.ok(!callsIt(t), t);
});
test("without the name: what is said to a computer is a request, what is said in a room is not", async () => {
  for (const t of ["Refresh this page.", "Reload this tab", "Refresh it", "Mute the Mac", "Undo that", "Shut this tab.", "Hide the window", "Skip this song", "Please reopen the last tab", "Minimise the window", "Load this page again."]) assert.ok(plainlyMeant(t), t);
  for (const t of ["Shut the door", "Shut up", "Hide the presents from her", "Skip lunch with me", "Lower your voice", "Restart the washing machine", "Load the dishwasher", "The page was fresh", "Because my sister is having lunch"]) assert.ok(!plainlyMeant(t), t);
  assert.equal((await classifyIntent(null, "Refresh this page.", {}, { strict: true })).instruction, true);
});
