// The words for what is being done, for the pill at the orb (src/agent/doing.js).
import test from "node:test";
import assert from "node:assert/strict";
import { doingStep, doingTool, placeOf, withDoing } from "../src/agent/doing.js";

test("every kind of action says what it does, in a few words", () => {
  const cases = [
    ["show_app", { app: "Photos" }, "Opening {app}"], ["web_go", { url: "https://www.youtube.com/" }, "Opening YouTube"],
    ["web_go", { url: "https://www.youtube.com/results?search_query=piano%20music", tab: "same" }, "Searching YouTube for piano music"],
    ["web_go", { url: "https://www.bbc.co.uk/news" }, "Opening BBC"], ["pick_result", { n: 2 }, "Opening the second result"],
    ["first_rule", { act: "click download", place: "web" }, "Clicking download"], ["first_rule", { act: "go to the Contents page (https://en.wikipedia.org/x)" }, "Opening Contents page"],
    ["in_front", { action: "scroll_down" }, "Scrolling down"], ["mac_settings", { volume: "0" }, "Turning the sound off"], ["mac_settings", { page: "bluetooth" }, "Opening Bluetooth settings"],
    ["files", { action: "list", path: "~/Documents" }, "Looking in Documents"], ["show_place", { map: "Lisbon" }, "Finding Lisbon"], ["mac", { do: "hide", app: "Chess" }, "Hiding {app}"],
    ["press_here", { name: "Save" }, "Clicking Save"], ["observe", { app: "Finder" }, "Looking at {app}"],
  ];
  for (const [name, args, words] of cases) assert.equal(doingTool(name, args), words, name);
  assert.equal(doingTool("web_there", { url: "https://x.com" }), null);
  assert.equal(doingTool("act", { app: "Notes", steps: [] }), null, "its steps say it");
});

test("a step names the button, never the words that are typed", () => {
  assert.equal(doingStep({ action: "click", label: "Save", app: "com.apple.TextEdit" }), "Clicking Save");
  assert.equal(doingStep({ action: "click", label: "element 12", app: "Notes" }), "Clicking in {app}");
  assert.equal(doingStep({ action: "type", label: "my password", app: "Notes" }), "Typing in {app}");
  assert.equal(doingStep({ action: "type", label: "my password" }), "Typing");
});

test("events carry the words and the app they are about", () => {
  const e = withDoing({ type: "tool", state: "started", name: "show_app", args: { app: "com.apple.Photos" } });
  assert.deepEqual([e.doing, e.app], ["Opening {app}", "com.apple.Photos"]);
  assert.equal(withDoing({ type: "tool", state: "done", name: "show_app" }).doing, undefined);
  assert.equal(withDoing({ type: "text", delta: "x" }).doing, undefined);
  assert.deepEqual(placeOf("not a url at all"), null);
});
