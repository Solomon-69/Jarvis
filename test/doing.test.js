// The words for what is being done, for the pill at the orb (src/agent/doing.js).
import test from "node:test";
import assert from "node:assert/strict";
import { doingStep, doingTool, nowDoing, placeOf, withDoing } from "../src/agent/doing.js";

test("every kind of action says what it does, in a few words", () => {
  const cases = [
    ["show_app", { app: "Photos" }, "Opening {app}"], ["web_go", { url: "https://www.youtube.com/" }, "Opening YouTube"],
    ["web_go", { url: "https://www.youtube.com/results?search_query=piano%20music", tab: "same" }, "Searching YouTube"],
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
  assert.equal(withDoing({ type: "tool", state: "done", name: "show_app" }).doing, "");
  assert.equal(withDoing({ type: "text", delta: "x" }).doing, undefined);
  assert.deepEqual(placeOf("not a url at all"), null);
});

test("the pill never repeats the request and never cuts anything off", () => {
  const said = ["Can you search YouTube for how to fix a leaking kitchen tap", "Find cheap flights from Zagreb to Rome in the second week of May", "Open the folder with my tax papers from last year", "Look up the opening hours of the national library on Sundays", "Turn on do not disturb until tomorrow morning",
    "Click on the button that says accept all and continue", "Run the shortcut called back up my photo library", "Read the file quarterly sales report final version", "Search Google for the best rowing machine under four hundred euros", "Find the Museum of Modern Art in New York on the map"];
  const calls = (w) => [["web_go", { url: `https://www.youtube.com/results?search_query=${encodeURIComponent(w)}` }], ["web_go", { url: `https://www.google.com/search?q=${encodeURIComponent(w)}` }], ["show_place", { map: w }], ["show_place", { folder: `~/${w}` }], ["press_here", { name: w }], ["press_named", { name: w, on: true }], ["press_named", { name: w }],
    ["look_up", { names: [w] }], ["open_app", { file: `~/${w}.pdf` }], ["app_web", { name: w }], ["first_rule", { act: `click ${w}` }], ["first_rule", { act: `open ${w}` }], ["mac_settings", { page: w }], ["mac", { do: "close_all", only: [w, w] }], ["files", { action: "find", path: `~/${w}` }], ["files", { action: "read", path: `~/${w}` }], ["shortcuts", { name: w }], ["in_front", { action: w }]];
  const three = (s) => { const x = s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean); return x.slice(2).map((_, i) => x.slice(i, i + 3).join(" ")); };
  let n = 0;
  for (const w of said) {
    const all = three(w), parts = [w, w.split(" ").slice(0, 3).join(" "), w.split(" ").slice(-3).join(" ")];
    for (const p of parts) for (const line of [...calls(p).map(([name, args]) => doingTool(name, args)), doingStep({ action: "click", label: p, app: "Safari" }), doingStep({ action: "menu", label: p }), doingStep({ action: "type", label: p, app: "Notes" })]) {
      n += 1;
      assert.ok(line && line.length <= 40 && !/…|\.\.\.|undefined/.test(line), `${line}`);
      assert.ok(!three(line).some((x) => all.includes(x)), `"${line}" repeats "${w}"`);
    }
  }
  assert.equal(n, 30 * 21);
});

test("the end of an action takes its words away; between the moves of a game it says that it plays", () => {
  assert.equal(withDoing({ type: "tool", name: "act", state: "done" }).doing, "");
  assert.equal(withDoing({ type: "tool", name: "observe", state: "failed" }).doing, "");
  assert.equal(withDoing({ type: "tool", name: "geo", state: "started", args: { read: [1, 2, 3], pin: [1, 2] } }).doing, "Playing GeoGuessr", "never told from the plan: the moves say it as they begin");
  assert.equal(withDoing({ type: "tool", name: "geo", state: "done" }).doing, "Playing GeoGuessr");
  const told = [];
  nowDoing((e) => told.push(e), "geo", "Driving along the road");
  assert.deepEqual(told.map((e) => withDoing(e).doing), ["Driving along the road"]);
});
