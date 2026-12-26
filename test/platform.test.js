import { test } from "node:test";
import assert from "node:assert/strict";
import { darwin } from "../src/platform/darwin.js";
import { sessionLines } from "../src/executor/native/doctor.js";
import { axIsThin } from "../src/screentext.js";
import { parseAxLine } from "../src/executor/axframe.js";

test("doctor: an interactive medium-integrity helper is ready; session 0 or elevated is called out", () => {
  const t = "executor[native, active]";
  assert.deepEqual(sessionLines(t, { interactive: true, session: 1, integrity: "medium" }),
    [`${t}  desktop session: interactive (session 1)`, `${t}  integrity: medium`]);
  const bad = sessionLines(t, { interactive: false, session: 0, integrity: "high" }).join("\n");
  assert.match(bad, /NOT READY: desktop session not interactive \(session 0\); start the helper from the signed-in desktop/);
  assert.match(bad, /integrity: high \(elevated; users run at medium/);
});

// The contract's AX sample (docs/windows-executor.md), with a title bar and a pane.
const CALC = [
  'Window: "Calculator", App: CalculatorApp.exe.',
  "0 window Calculator, ID: main",
  "\t1 title bar Calculator",
  "\t\t2 button 最小化, ID: Minimize",
  "\t\t3 button 关闭, ID: Close",
  "\t4 pane",
  "\t\t5 group Display is 0",
  "\t\t\t7 text Description: Display is 0, ID: CalculatorResults",
  "\t\t\t17 button Five, ID: num5Button, Secondary Actions: Invoke",
  "34 menu bar",
].join("\n");

test("Windows AX text: title bar and panes are chrome, controls are content; lines parse", () => {
  assert.equal(axIsThin(CALC), false);
  assert.equal(axIsThin(CALC.split("\n").slice(0, 5).concat("\t4 pane", "34 menu bar").join("\n")), true, "only window chrome");
  assert.deepEqual(parseAxLine("\t\t\t17 button Five, ID: num5Button, Secondary Actions: Invoke"), { id: "num5Button", text: "Five", label: "Five" });
  assert.deepEqual(parseAxLine("\t3 edit Text Editor, ID: RichEditBox"), { id: "RichEditBox", text: "Text Editor", label: "Text Editor" });
  assert.equal(parseAxLine("\t6 list item Recent").text, "Recent");
  assert.equal(parseAxLine("\t6 tab item Settings, ID: tab2").text, "Settings");
  assert.equal(parseAxLine("\t6 tree item Desktop").text, "Desktop");
  assert.equal(parseAxLine("\t6 custom Canvas").text, "Canvas");
  assert.equal(parseAxLine("\t6 hyperlink Learn more").text, "Learn more");
  assert.deepEqual(parseAxLine("\t5 check box Word wrap"), { id: undefined, text: "Word wrap", label: "Word wrap" });
  assert.deepEqual(parseAxLine("\t\t\t7 text Description: Display is 0, ID: CalculatorResults"), { id: "CalculatorResults", text: "Display is 0", label: "Display is 0" });
});

test("macOS: open_app tries an unknown bundle id once more by its last part as the app's name", async () => {
  const ran = [];
  const known = new Set(["-b com.apple.Numbers", "-a Numbers", "-a TextEdit"]);
  const run = (cmd, args, _o, cb) => { ran.push(args.join(" ")); cb(known.has(args.slice(-2).join(" ")) ? null : new Error("LSCopyApplicationURLsForBundleIdentifier() failed")); };
  assert.equal(await darwin.openApp("com.apple.Numbers", {}, run), "com.apple.Numbers");
  assert.equal(await darwin.openApp("TextEdit", { front: true }, run), "TextEdit");
  await assert.rejects(darwin.openApp("com.example.Nothing", {}, run), /^Error: open com\.example\.Nothing: LSCopyApplicationURLs/);
  assert.deepEqual(ran, ["-g -b com.apple.Numbers", "-a TextEdit", "-g -b com.example.Nothing", "-g -a Nothing"]);
});

test("open_app with file hands the expanded local path to the app in the background", async () => {
  const ran = [];
  const run = (cmd, args, _o, cb) => { ran.push([cmd, ...args]); cb(null); };
  const yes = () => true;
  await darwin.openApp("Safari", { file: "~/Desktop/demo/page.html", exists: yes }, run);
  await darwin.openApp("com.apple.Safari", { file: "file:///tmp/my%20page.html", exists: yes }, run);
  assert.equal(ran[0][0], "open");
  assert.deepEqual(ran[0].slice(1, 4), ["-g", "-a", "Safari"]);
  assert.match(ran[0][4], /\/Desktop\/demo\/page\.html$/);
  assert.deepEqual(ran[1], ["open", "-g", "-b", "com.apple.Safari", "/tmp/my page.html"]);
});

test("open_app with a file not there yet waits for it, then says to observe the saving app", async () => {
  const ran = [];
  const run = (cmd, args, _o, cb) => { ran.push(args.at(-1)); cb(null); };
  let n = 0;
  await darwin.openApp("Safari", { file: "/tmp/late.html", exists: () => ++n > 2 }, run);
  assert.deepEqual(ran, ["/tmp/late.html"]);
  await assert.rejects(darwin.openApp("Safari", { file: "/tmp/never.html", exists: () => false }, run),
    /^Error: open Safari: \/tmp\/never\.html does not exist yet\. If an app was just saving it, observe that app/);
  assert.equal(ran.length, 1);
  await darwin.openApp("Safari", { file: "https://example.com/", exists: () => false }, run);
  assert.equal(ran.at(-1), "https://example.com/");
});
