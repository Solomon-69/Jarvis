// Ordinary Mac actions without a model: every wording of the list has its action, and sentences about something else are left alone.
import test from "node:test";
import assert from "node:assert/strict";
import { systemPlan } from "../src/agent/instant-system.js";
import { loosePlan } from "../src/agent/instant-loose.js";
const find = (s) => ({ safari: "Safari", notes: "Notes" })[String(s).toLowerCase()] ?? null, one = (s) => { const c = systemPlan(s, find)?.[0] ?? loosePlan(s); return c && [c.name, ...Object.values(c.args)].join(" "); };
test("said in the usual words or in any others", () => {
  for (const [s, want] of [["left half please", "mac arrange left"], ["put this window in the top left corner", "mac arrange topleft"], ["Shove it over to the right, half screen", "mac arrange right"], ["move this window to the other screen", "mac arrange other"], ["record my screen", "mac record"],
    ["film only this window please", "mac record window"], ["stop the recording", "mac record true"], ["Get me out of full screen", "in_front leave_full_screen"], ["go full screen", "in_front full_screen"], ["put the dock on the left", "mac pref dock side left"], ["The dock is too big, make it smaller", "mac dock_size smaller"],
    ["mute my microphone", "mac level input mute"], ["send the audio to my headphones", "mac sound_device headphones"], ["use the MacBook speakers", "mac sound_device macbook"], ["turn off tap to click", "mac pref tap to click off"], ["everything on the screen bigger", "mac display_scale bigger"], ["keyboard light to 40 percent", "mac control keyboard light 40"]])
    assert.equal(one(s), want, s);
});
test("two apps side by side, whichever is named first", () => {
  assert.deepEqual(systemPlan("Notes on the right and Safari on the left", find).at(-1).args, { do: "arrange", left: "Safari", right: "Notes" });
});
test("the same words about something else set nothing off", () => {
  for (const s of ["write a note about the left window in the kitchen", "what is dark mode good for", "record a voice memo about the meeting", "move the meeting to the right day", "move the picture to the left side of the page", "make the text in this document bigger", "turn off the light in the kitchen",
    "book a table in the corner", "take the bin out tomorrow", "why is my battery empty so fast", "send a message about the sound", "put the shopping on the other list", "how do I record my screen", "never turn off the display"]) assert.equal(loosePlan(s), null, s);
});
test("a setting said with always is done, not kept as a rule", async () => {
  const { keepPlan } = await import("../src/agent/kept-rules.js");
  assert.equal(keepPlan("Always show the menu bar"), null); assert.equal(keepPlan("Always show the scroll bars"), null); assert.ok(keepPlan("Always use Apple Mail for email"));
});
