import { test } from "node:test";
import assert from "node:assert/strict";
import { instantPlan } from "../src/agent/instant.js";
import { clock, dayOf, dayPlan } from "../src/agent/instant-day.js";
import { convert, placeTime } from "../src/agent/native-tools/places.js";
import { forgetSubject, setSubject } from "../src/agent/subject.js";

const APPS = ["Calculator", "Notes", "Safari", "Calendar"];
const find = (n) => APPS.find((a) => a.toLowerCase() === String(n).trim().toLowerCase()) ?? null;
const calls = (t) => instantPlan(t, { find, os: "darwin" })?.rounds.flat().map((c) => [c.name, c.args]);

test("what the Mac does by itself needs no model", () => {
  forgetSubject();
  assert.deepEqual(calls("How much battery?"), [["mac", { do: "battery" }]]);
  assert.deepEqual(calls("Hide everything else"), [["mac", { do: "hide_all", front: true }]]);
  assert.deepEqual(calls("Put Safari on the left, Notes on the right").at(-1), ["mac", { do: "arrange", left: "Safari", right: "Notes" }]);
  assert.deepEqual(calls("Put Safari on the left half and Notes on the right half of the screen").at(-1), ["mac", { do: "arrange", left: "Safari", right: "Notes" }]);
  assert.deepEqual(calls("Screenshot the top half"), [["mac", { do: "screenshot", part: "top" }]]);
  assert.deepEqual(calls("Make a text file called hello in it"), [["mac_files", { do: "make_file", name: "hello", in: "it" }]]);
  assert.deepEqual(calls("Make this picture 800 wide"), [["mac_files", { do: "picture", path: "this picture", width: 800 }]]);
  assert.deepEqual(calls("Find the trackpad setting"), [["mac_settings", { page: "trackpad" }]]);
});

test("the second half of a sentence knows what the first was about", () => {
  assert.deepEqual(calls("Open Notes, then close it"), [["open_app", { app: "Notes" }], ["mac", { do: "close_all", only: ["Notes"] }]]);
  assert.deepEqual(calls("Switch to dark mode, then light mode").map((c) => c[1].state), ["on", "off"]);
  assert.deepEqual(calls("Turn Stage Manager on, then off").map((c) => c[1].state), ["on", "off"]);
  assert.deepEqual(calls("Close this tab, then bring it back").map((c) => c[1].action), ["close_tab", "reopen_tab"]);
  assert.deepEqual(calls("Bin that copy, then undo").map((c) => c[1].do), ["bin", "put_back"]);
});

test("a sentence that wants more than one of these goes to the brain", () => {
  forgetSubject();
  for (const t of ["delete my notes", "move it to 4", "mark it done", "delete all events", "find the note about milk", "type a line with accents", "hide my bank details", "copy that to an email", "rename the screenshots by date"]) assert.equal(calls(t), undefined, t);
});

test("days and hours the way people say them", () => {
  const now = new Date(2026, 11, 25, 20, 0); // a Friday evening
  assert.equal(clock("3"), "15:00"); assert.equal(clock("9"), "09:00"); assert.equal(clock("12", "30", "am"), "00:30"); assert.equal(clock("25"), null);
  assert.equal(dayOf("tomorrow", now), "2026-12-26"); assert.equal(dayOf("friday", now), "2027-01-01");
  assert.deepEqual(dayPlan("Add Test tomorrow at 3", now)[0].args, { action: "add", title: "Test", start: "2026-12-26 15:00" });
  assert.deepEqual(dayPlan("Add a reminder called Buy milk for tomorrow at 9", now)[0], { name: "reminders", args: { action: "add", title: "Buy milk", due_date: "2026-12-26", due_time: "09:00" } });
  assert.equal(dayPlan("What's on my calendar on Monday?".replace("?", ""), now)[0].args.from, "2026-12-28");
  assert.deepEqual(dayPlan("Remind me to test at 6", now)[0].args, { action: "add", title: "test", due_date: "2026-12-26", due_time: "18:00" });
  setSubject({ event: { title: "Test", day: "2026-12-26" } });
  assert.deepEqual(dayPlan("Move it to 4", now)[0].args, { action: "change", title: "Test", from: "2026-12-26", start: "2026-12-26 16:00" });
  forgetSubject();
});

test("units and cities", () => {
  assert.equal(convert("10 miles in km"), "10 miles is 16.09 km.");
  assert.equal(convert("20 celsius in fahrenheit"), "20 celsius is 68 fahrenheit.");
  assert.equal(convert("10 miles in kg"), null);
  assert.match(placeTime("Tokyo", new Date("2026-12-25T19:00:00Z")), /^It is 04:00 on Saturday in Tokyo/);
  assert.equal(placeTime("Nowhere"), null);
});

test("brightness and music keys; pause never starts what is silent", async () => {
  assert.deepEqual(calls("Turn brightness up"), [["mac", { do: "brightness", to: "up" }]]);
  assert.deepEqual(calls("Replace test with check"), [["mac", { do: "replace", find: "test", with: "check" }]]);
  assert.equal(calls("change the title to something nicer"), undefined);
  assert.deepEqual(calls("Next song"), [["mac", { do: "music", key: "next" }]]);
  if (process.platform !== "darwin") return;
  const { runMac } = await import("../src/agent/native-tools/mac.js"), keys = [], rt = { executor: { op: async (_op, a) => { keys.push(a.key); return {}; } } };
  assert.match((await runMac({ do: "music", key: "pause" }, { rt, run: async () => "" })).text, /Nothing is playing/);
  assert.deepEqual(keys, []);
  await runMac({ do: "music", key: "pause" }, { rt, run: async () => "pid 1(coreaudiod): [0x1] 00:01:00 PreventUserIdleSystemSleep named: \"com.apple.audio.BuiltInSpeakerDevice.context.preventuseridlesleep\"" });
  assert.deepEqual(keys, ["play"]);
});

test("a capital letter changes nothing: speech begins its sentences with one", () => {
  forgetSubject();
  for (const t of ["hide the dock", "show the dock", "show hidden files", "next desktop", "previous desktop", "turn on stage manager", "screenshot the top half", "keep my mac awake for 2 hours", "turn brightness down", "put safari on the left, notes on the right"]) {
    const up = t.replace(/\b\w/g, (c) => c.toUpperCase());
    assert.deepEqual(JSON.stringify(calls(up)).toLowerCase(), JSON.stringify(calls(t)).toLowerCase(), t);
  }
  assert.deepEqual(calls("Hide the dock"), [["mac", { do: "dock", state: "on" }]]);
});

test("drawings cleared, a brightness in percent, a menu closed", () => {
  assert.deepEqual(calls("Clear the drawings"), [["mark_screen", { shape: "clear" }]]);
  assert.deepEqual(calls("Set the brightness to 3 percent"), [["mac", { do: "brightness", to: "3" }]]);
  assert.deepEqual(calls("Close that menu"), [["mac", { do: "views", view: "menu" }]]);
});

test("Control Center is used for what it holds", () => {
  for (const [t, args] of [["Turn off Bluetooth", { what: "bluetooth", state: "off" }], ["AirDrop on", { what: "airdrop", state: "on" }], ["Set AirDrop to contacts only", { what: "airdrop", choose: "Contacts Only" }],
    ["Is Night Shift on?", { what: "night shift", state: "look" }], ["Turn Wi-Fi off and back on", { what: "wi-fi", state: "cycle" }], ["Set the keyboard light to 40 percent", { what: "keyboard light", to: "40" }]])
    assert.deepEqual(calls(t), [["mac", { do: "control", ...args }]], t);
});

/** A Mac whose Control Centre opens and closes with the same key, as the real one does. */
const macWithCentre = ({ open = false, dead = false } = {}) => {
  const seen = { open, keys: 0, ops: [] };
  const op = async (name, args) => {
    seen.ops.push([name, args]);
    if (name === "systemkey") { seen.keys += 1; if (!dead) seen.open = !seen.open; return {}; }
    if (name === "shows") return { shows: seen.open };
    return { was: true };
  };
  return { seen, rt: { executor: { op } } };
};

test("Control Centre that is open already is left open, and is closed only when asked", async () => {
  const { runMac } = await import("../src/agent/native-tools/mac.js");
  const mac = macWithCentre();
  const key = (extra) => runMac({ do: "key", what: "control centre", ...extra }, { rt: mac.rt, os: "darwin" });
  assert.match((await key()).text, /is open/);
  assert.match((await key()).text, /is open/);
  assert.deepEqual([mac.seen.open, mac.seen.keys], [true, 1]);
  assert.match((await key({ off: true })).text, /is closed/);
  assert.match((await key({ off: true })).text, /is closed/);
  assert.deepEqual([mac.seen.open, mac.seen.keys], [false, 2]);
});

test("a key that opened nothing is not called open", async () => {
  const { runMac } = await import("../src/agent/native-tools/mac.js");
  const mac = macWithCentre({ dead: true });
  assert.match((await runMac({ do: "key", what: "spotlight" }, { rt: mac.rt, os: "darwin" })).text, /^error/);
});

test("the desktop is shown and the windows come back through the helper, which looks", async () => {
  const { runMac } = await import("../src/agent/native-tools/mac.js");
  assert.deepEqual(calls("Show the desktop"), [["mac", { do: "views", view: "desktop" }]]);
  assert.deepEqual(calls("Bring my windows back"), [["mac", { do: "views", view: "windows_back" }]]);
  assert.deepEqual(calls("Close control centre"), [["mac", { do: "key", what: "control centre", off: true }]]);
  const mac = macWithCentre();
  await runMac({ do: "views", view: "desktop" }, { rt: mac.rt, os: "darwin" });
  await runMac({ do: "views", view: "windows_back" }, { rt: mac.rt, os: "darwin" });
  assert.deepEqual(mac.seen.ops, [["spaces", { do: "desktop" }], ["spaces", { do: "desktop_off" }]]);
});
