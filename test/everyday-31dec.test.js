// What thirty everyday requests, spoken one after the other, got wrong on 31 Dec 2026.
import { test } from "node:test";
import assert from "node:assert/strict";
import { homedir } from "node:os";
import { join } from "node:path";
import { mayGo } from "../src/agent/native-tools/mac-files.js";
import { inFront, runInFront } from "../src/agent/native-tools/in-front.js";
import { runMacSettings } from "../src/agent/native-tools/macsettings.js";
import { planPart } from "../src/agent/live/plan.js";
import { forgetSubject, setSubject, subject } from "../src/agent/subject.js";

test("the folders a Mac or a person's work lives in are never renamed, moved or binned", () => {
  const h = homedir();
  for (const p of [h, "/", "/Applications", "/Users", "/Volumes/Disk", join(h, "Downloads"), join(h, "Desktop"), join(h, ".ssh"), join(h, "Library", "Fonts"), join(h, "Library/Mobile Documents/com~apple~CloudDocs"), join(h, "Library/Mobile Documents/com~apple~CloudDocs/Desktop")]) assert.equal(mayGo(p), false, p);
  for (const p of [join(h, "Desktop/Test Lemon"), join(h, "Projects"), join(h, "Downloads/a.dmg"), "/Volumes/Disk/Films", join(h, "Library/Mobile Documents/com~apple~CloudDocs/Desktop/a.txt")]) assert.equal(mayGo(p), true, p);
});

test("it is the folder just made, and a file worked on after that", () => {
  forgetSubject(); setSubject({ folder: "/a/New", it: "/a/New" }); assert.equal(subject("it"), "/a/New");
  setSubject({ file: "/a/b.txt" }); assert.equal(subject("it"), "/a/b.txt"); assert.equal(subject("folder"), "/a/New"); forgetSubject();
});

test("a settings page somebody asks for stands in front; one Jarvis needs stays behind", async () => {
  const asked = [], run = async (_c, a) => { asked.push(a); return ""; };
  assert.equal((await runMacSettings({ page: "bluetooth" }, { run, said: "" })).text, "ok: System Settings shows bluetooth"); assert.equal(asked[0].includes("-g"), false);
  assert.match((await runMacSettings({ page: "bluetooth" }, { run, said: "", behind: true })).text, /in the background/); assert.equal(asked[1][0], "-g");
});

test("scroll to the part about something is one step, and says where it is", async () => {
  for (const [said, text] of [["scroll down to the part about mars", "mars"], ["go to the section called early life", "early life"], ["take me to the part where it talks about the eruption", "eruption"], ["scroll back up to the heading history", "history"]]) assert.deepEqual(inFront(said), { action: "scroll_to", text }, said);
  assert.equal(inFront("scroll to the bottom").action, "bottom"); assert.equal(inFront("scroll down").action, "scroll_down");
  const go = (at) => runInFront({ action: "scroll_to", text: "Mars", app: "com.apple.Safari" }, { rt: { engine: { x: { key() {}, pagePart: async () => at } } }, os: "darwin" });
  assert.match((await go({ heading: "Volcanoes on other celestial bodies", under: true, shown: true })).text, /^ok: The part about Mars .* under “Volcanoes on other/);
  assert.match((await go({ no: "words" })).text, /^error: the page never says "Mars"/); assert.match((await go({ heading: "Mars", under: false, shown: false })).text, /^error/);
});

test("scroll down waits a little for the rest of its sentence", () => assert.equal(planPart("scroll down")?.ends, true));
