// Two versions of one app: the newest is taken, by every name, for opening, for scripts and for files. All apps here are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { basename } from "node:path";
import { compareVersions, createNewest, newestInScript, newestName, openTarget, sameApp } from "../src/platform/newest.js";
import { darwin } from "../src/platform/darwin.js";
import { openFileArgs } from "../src/agent/native-tools/sh.js";

const OLD = { id: "com.apple.iWork.Numbers", version: "14.5" }, NEW = { id: "com.apple.Numbers", version: "16.0" };
const mac = (apps, os = "27.3.1") => createNewest({ dirs: ["/Applications"], list: () => Object.keys(apps).map((n) => `${n}.app`), info: (p) => apps[basename(p, ".app")], stamp: () => 1, os: () => os, real: (p) => p });
const both = mac({ Numbers: OLD, "Numbers Creator Studio": NEW, Notes: { id: "com.apple.Notes", version: "4.1" } }), PATH = "/Applications/Numbers Creator Studio.app";

test("the newest version, whatever it is asked for by", () => {
  for (const q of ["Numbers", "numbers", "Numbers Creator Studio", "com.apple.Numbers", "com.apple.iWork.Numbers", "/Applications/Numbers.app"]) assert.equal(both(q)?.path, PATH, q);
  assert.equal(newestName("Numbers", both), "com.apple.Numbers");
  assert.deepEqual(openTarget("com.apple.iWork.Numbers", both), ["-a", PATH]);
});
test("the higher version number wins, not the name", () => {
  const of = mac({ Numbers: { ...OLD, version: "17.2" }, "Numbers Creator Studio": NEW });
  assert.equal(of("com.apple.Numbers").path, "/Applications/Numbers.app");
  assert.ok(compareVersions("16.10", "16.9") > 0 && compareVersions("9.4", "10") < 0 && compareVersions("16", "16.0") === 0);
});
test("a Mac with only the older one gets that one, also in scripts written for the newer", () => {
  const of = mac({ Numbers: OLD });
  assert.deepEqual(openTarget("Numbers", of), ["-a", "Numbers"]);
  assert.equal(newestInScript('application id "com.apple.Numbers"', of), 'application id "com.apple.iWork.Numbers"');
});
test("a version this macOS cannot run is not taken", () => {
  const of = mac({ Numbers: OLD, "Numbers Creator Studio": { ...NEW, needs: "26.0" } }, "15.6");
  assert.equal(of("com.apple.Numbers").version, "14.5");
});
test("the year in a name and in an id: Premiere Pro 2027 before 2026", () => {
  const of = mac({ "Adobe Premiere Pro 2026": { id: "com.adobe.PremierePro.26", version: "26.5" }, "Adobe Premiere Pro 2027": { id: "com.adobe.PremierePro.27", version: "27.0.0" } });
  for (const q of ["Adobe Premiere Pro", "Adobe Premiere Pro 2026", "com.adobe.PremierePro.26"]) assert.equal(of(q)?.id, "com.adobe.PremierePro.27", q);
});
test("two copies under one id: the newer by its place", () => {
  const of = mac({ Blender: { id: "org.blenderfoundation.blender", version: "4.5" }, "Blender 5": { id: "org.blenderfoundation.blender", version: "5.1" } });
  assert.equal(newestName("org.blenderfoundation.blender", of), "/Applications/Blender 5.app");
});
test("other apps are left alone", () => {
  assert.equal(both("Notes"), null);
  assert.equal(both("com.apple.iCal"), null);
  assert.equal(sameApp({ name: "Google Chrome", id: "com.google.Chrome" }, { name: "Google Chrome Beta", id: "com.google.Chrome.beta" }), false);
  assert.equal(sameApp({ name: "Adobe Premiere Pro 2027", id: "com.adobe.PremierePro.27" }, { name: "Adobe Media Encoder 2027", id: "com.adobe.ame.application.27" }), false);
});
test("scripts go to the newest by name and by id, in both languages", () => {
  assert.equal(newestInScript('application "Numbers"', both), 'application id "com.apple.Numbers"');
  assert.equal(newestInScript('Application("com.apple.iWork.Numbers").documents()', both), 'Application("com.apple.Numbers").documents()');
  assert.equal(newestInScript('application "Notes"', both), 'application "Notes"');
});
test("opening an app or a file runs the newest, once, with no try at the older when it fails", async () => {
  const ran = [], run = (_c, a, _o, cb) => { ran.push(a.join(" ")); cb(new Error("busy")); };
  await assert.rejects(darwin.openApp("Numbers", { file: "/tmp/a.csv", exists: () => true, newest: both }, run), /busy/);
  assert.deepEqual(ran, [`-g -a ${PATH} /tmp/a.csv`]);
  assert.deepEqual(await openFileArgs("/tmp/a.numbers", { of: both, ask: async () => "/Applications/Numbers.app" }), ["-a", PATH, "/tmp/a.numbers"]);
  assert.deepEqual(await openFileArgs("/tmp/a.txt", { of: both, ask: async () => "/Applications/Notes.app" }), ["/tmp/a.txt"]);
});
