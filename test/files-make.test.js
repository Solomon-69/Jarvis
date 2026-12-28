import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runMore } from "../src/agent/native-tools/files-more.js";
import { runCalendar } from "../src/agent/native-tools/calendar.js";

const mac = { skip: process.platform !== "darwin" };

test("files are moved and zipped in one call, and nothing is replaced", mac, async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "home-"))), dir = join(home, "Trip");
  mkdirSync(dir);
  for (const n of ["a.pdf", "b.pdf", "c.txt"]) writeFileSync(join(dir, n), n);
  const r = await runMore("move", { path: "~/Trip", names: ["*.pdf"], to: "Receipts", zip: true }, { home });
  assert.match(r.text, /moved 2[\s\S]*ok: made ~\/Trip\/Receipts\.zip/);
  assert.match(execFileSync("/usr/bin/unzip", ["-l", join(dir, "Receipts.zip")], { encoding: "utf8" }), /Receipts\/a\.pdf[\s\S]*Receipts\/b\.pdf/);
  assert.match((await runMore("zip", { path: "~/Trip/Receipts" }, { home })).text, /already there/);
  assert.match((await runMore("zip", { path: "/etc" }, { home })).text, /^error/);
});

test("a picture is turned and saved in another format, the original stays", mac, async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "home-"))), png = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8DwHwQZGBgAGfgD/VVQ6hUAAAAASUVORK5CYII=";
  writeFileSync(join(home, "p.png"), Buffer.from(png, "base64"));
  const r = await runMore("picture", { path: "~/p.png", turn: "right", to: "turned.jpg" }, { home });
  assert.match(r.text, /^ok: made ~\/turned\.jpg, turned 90/);
  assert.match(execFileSync("/usr/bin/sips", ["-g", "pixelWidth", "-g", "pixelHeight", "-g", "format", join(home, "turned.jpg")], { encoding: "utf8" }), /pixelWidth: 1[\s\S]*pixelHeight: 2[\s\S]*jpeg/);
  assert.ok(existsSync(join(home, "p.png")));
  assert.match((await runMore("picture", { path: "~/p.png", to: "x.exe" }, { home })).text, /not a picture format/);
});

test("an event can have an alert, a place and notes", async () => {
  let script = "";
  const run = async (cmd, args) => { script = args.at(-1); return "Home"; };
  const r = await runCalendar({ action: "add", title: "Survey", start: "2027-03-14 15:00", alert_minutes: 60, location: "Pier 2" }, { run });
  assert.match(r.text, /alert 60 minutes before/);
  assert.match(script, /location: "Pier 2"[\s\S]*DisplayAlarm\(\{ triggerInterval: -60 \}\)/);
});

test("lines go to the end of a text file and what stood there stays", async () => {
  const home = mkdtempSync(join(tmpdir(), "jv-append-"));
  writeFileSync(join(home, "hills.txt"), "Hills");
  assert.match((await runMore("append", { path: "~/hills.txt", text: "Ben Nevis: 1,345 m\n" }, { home })).text, /^ok/);
  assert.equal(readFileSync(join(home, "hills.txt"), "utf8"), "Hills\nBen Nevis: 1,345 m\n");
  writeFileSync(join(home, ".zshrc"), "x");
  for (const path of ["~/none.txt", "~/.zshrc", "/etc/hosts"]) assert.match((await runMore("append", { path, text: "y" }, { home })).text, /^error/, path);
});

test("a folder of pictures is made smaller in one go, in a new folder beside them", mac, async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "walk-"))); mkdirSync(join(home, "Walk"));
  writeFileSync(join(home, "p.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  for (const n of ["one.png", "two.png"]) copyFileSync(join(home, "p.png"), join(home, "Walk", n));
  const r = await runMore("picture", { path: "~/Walk", width: 20, to: "Small/*.jpg" }, { home });
  assert.match(r.text, /^ok: 2 of 2 pictures made/); assert.deepEqual(readdirSync(join(home, "Walk", "Small")).sort(), ["one.jpg", "two.jpg"]);
  assert.match((await runMore("picture", { path: "~/Walk/one.png", width: 10, to: "Tiny/one.jpg" }, { home })).text, /^ok/); assert.ok(existsSync(join(home, "Walk/Tiny/one.jpg")) && !existsSync(join(home, "Tiny")));
});

test("a new text file is written in one call; the user's own are never written over", async () => {
  const home = mkdtempSync(join(tmpdir(), "jv-write-")); writeFileSync(join(home, "mine.txt"), "mine");
  const write = async (path, text) => (await runMore("write", { path, text }, { home })).text;
  assert.match(await write("~/new.txt", "one\ntwo\n"), /^ok: made ~\/new\.txt/); assert.equal(readFileSync(join(home, "new.txt"), "utf8"), "one\ntwo\n");
  assert.match(await write("~/new.txt", "three"), /^ok: wrote/); assert.equal(readFileSync(join(home, "new.txt"), "utf8"), "three\n");
  writeFileSync(join(home, "new.txt"), "changed by the user"); assert.match(await write("~/new.txt", "x"), /^error: .*is the user's/);
  for (const p of ["~/mine.txt", "~/.zshrc", "~/a.command", "~/none/a.txt", "/etc/hosts.txt"]) assert.match(await write(p, "x"), /^error/, p);
  assert.equal(readFileSync(join(home, "mine.txt"), "utf8"), "mine");
});
