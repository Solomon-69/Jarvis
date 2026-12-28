import { runMath } from "../src/agent/native-tools/math-tool.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rankNotes } from "../src/agent/native-tools/notes-find.js";
import { runDates } from "../src/agent/native-tools/dates.js";
import { runDocument, toHtml } from "../src/agent/native-tools/document.js";
import { runFiles } from "../src/agent/native-tools/files.js";
import { nowLine } from "../src/agent/thread.js";

test("notes are found by any form of the words, the title first", () => {
  const n = (title, text, changed = 1) => ({ title, text, changed });
  const all = [n("Shopping", "milk"), n("Rome", "our trip in May"), n("Trips", "ideas"), n("Misc", "stripes")];
  assert.deepEqual(rankNotes(all, "the notes about my trip").map((x) => x.title), ["Trips", "Rome"]);
  assert.deepEqual(rankNotes(all, "boat"), []);
});

test("clashes are found exactly, and touching days do not clash", () => {
  const r = (events) => runDates({ events }).text;
  assert.match(r([{ name: "A", start: "2027-03-14", end: "2027-03-19" }, { name: "B", start: "2027-03-17", end: "2027-03-21" }]), /CLASH: A and B overlap on Wed, 17 Mar 2027 to Fri, 19 Mar 2027/);
  assert.match(r([{ name: "A", start: "2027-03-14", end: "2027-03-16" }, { name: "B", start: "2027-03-17" }]), /no clashes/);
  assert.match(r([{ name: "A", start: "2027-03-14 09:00", end: "2027-03-14 10:00" }, { name: "B", start: "2027-03-14 10:00" }]), /no clashes/);
  assert.match(r([{ name: "A", start: "March 3" }]), /^error/);
});

test("a document holds its text and table, and never replaces one", { skip: process.platform !== "darwin" }, async () => {
  const home = mkdtempSync(join(tmpdir(), "doc-")), opened = [];
  const { exec } = await import("../src/agent/native-tools/sh.js");
  const run = (cmd, args, o) => (cmd === "/usr/bin/open" ? (opened.push(args.at(-1)), Promise.resolve("")) : exec(cmd, args, o));
  const a = { title: "Trips <2027>", text: "# Plan\n- one\nBye", table: { columns: ["Trip", "From"], rows: [["Oslo & co", "17 March"]] } };
  const one = await runDocument(a, { run, home }), two = await runDocument(a, { run, home });
  assert.match(one.text, /^ok: made ~\/Documents\/Trips <2027>\.docx with a table of 1 rows/);
  assert.notEqual(one.file, two.file);
  assert.equal(opened.length, 2);
  assert.match(toHtml(a), /Oslo &amp; co/);
});

test("files move by pattern into a new folder, never over another file, never outside home", async () => {
  const home = mkdtempSync(join(tmpdir(), "files-")), d = join(home, "Desktop");
  mkdirSync(d);
  for (const f of ["Shot 1.png", "Shot 2.png", "plan.txt"]) writeFileSync(join(d, f), f);
  const go = (a) => runFiles(a, { home }).then((r) => r.text);
  assert.match(await go({ action: "move", path: "Desktop", names: ["Shot *.png"], to: "Old" }), /^ok: moved 2/);
  assert.deepEqual(readdirSync(join(d, "Old")), ["Shot 1.png", "Shot 2.png"]);
  writeFileSync(join(d, "Shot 1.png"), "new");
  assert.match(await go({ action: "move", names: ["~/Desktop/Shot 1.png"], to: "~/Desktop/Old" }), /already in/);
  assert.match(await go({ action: "move", path: "Desktop", names: ["plan.txt"], to: "/etc" }), /^error/);
  assert.equal(existsSync(join(d, "plan.txt")), true);
  assert.match(await go({ action: "read", path: "Desktop/plan.txt" }), /plan\.txt/);
});

test("a request that speaks of time is told the date", () => {
  const at = new Date(2026, 11, 25, 9, 5);
  assert.equal(nowLine("remind me tomorrow", at), "[now: Friday 2026-12-25 09:05; coming days: Sat 12-26, Sun 12-27, Mon 12-28, Tue 12-29, Wed 12-30, Thu 12-31, Fri 01-01]");
  assert.equal(nowLine("open Safari", at), "");
});

test("a sum is exact, with brackets and thousands, and nonsense is refused", () => {
  const t = (expression) => runMath({ expression }).text;
  assert.equal(t("310.50 + 1,025 + €310"), "ok: 1645.5");
  assert.equal(t("(12+3)*4"), "ok: 60");
  assert.match(t("12 abc"), /^error/);
  assert.match(t("(1+2"), /^error/);
});

test("a telling word beats one that many notes have", () => {
  const n = (title, text) => ({ title, text, changed: 1 });
  const many = Array.from({ length: 18 }, (_, i) => n(`Trip ${i}`, "a trip"));
  assert.deepEqual(rankNotes([...many, n("Lisbon trips", "14 to 19 March")], "lisbon trips").map((x) => x.title), ["Lisbon trips"]);
  assert.deepEqual(rankNotes([...many, n("Paint", "white"), n("Boiler", "gas")], "paint boiler").map((x) => x.title).sort(), ["Boiler", "Paint"]);
});

test("a whole folder is read in one call, and what cannot be read is named", async () => {
  const home = mkdtempSync(join(tmpdir(), "home-"));
  mkdirSync(join(home, "Bills")); writeFileSync(join(home, "Bills", "a.txt"), "Total 10"); writeFileSync(join(home, "Bills", "b.txt"), "Total 20"); writeFileSync(join(home, "Bills", "c.png"), "x");
  const { text } = await runFiles({ action: "read", path: "~/Bills" }, { home });
  assert.match(text, /^ok: 2 documents[^]*Total 10[^]*Total 20[^]*Not read: c\.png/);
  for (let i = 0; i < 40; i++) writeFileSync(join(home, "Bills", `n${i}.txt`), `Bill ${i} ends. ${i === 7 ? "x".repeat(5000) : ""}`);
  const many = (await runFiles({ action: "read", path: "~/Bills" }, { home })).text;
  assert.match(many, /^ok: 42 documents/); assert.match(many, /Bill 39 ends/); assert.match(many, /cut: read this file alone/); assert.ok(many.length < 31_000 + 42 * 60);
});

test("only the amounts of the kind asked for are added", () => {
  const items = [{ what: "ferry", kind: "travel", amount: 112.75 }, { what: "train", kind: "Travel", amount: 48.6 }, { what: "dinner", kind: "food", amount: 31.2 }];
  assert.match(runMath({ items, kind: "travel" }).text, /^ok: 161\.35 for travel .*left out: dinner 31\.2, food$/);
  assert.match(runMath({ items }).text, /^ok: 192\.55 /);
  const all = items.map((x) => ({ ...x, kind: "travel" }));
  assert.match(runMath({ items: all, kind: "travel" }).text, /^ok: 161\.35 for travel .*left out: dinner 31\.2, food$/, "a dinner is food whatever the model calls it");
  const vague = [{ what: "Marlowe", kind: "travel", amount: 5 }, { what: "Quill", kind: "travel", amount: 6 }];
  assert.match(runMath({ items: vague, kind: "travel" }).text, /^error: not added yet.*Marlowe/);
  assert.match(runMath({ items: vague, kind: "travel" }).text, /^ok: 11 for travel/);
  assert.match(runMath({ items: [{ what: "hotel", kind: "travel", amount: 80 }, { what: "lunch", kind: "food", amount: 9 }], kind: "travel" }).text, /^ok: 80 /);
  assert.match(runMath({ items, kind: "rent" }).text, /^error: no item/);
});

test("a folder of 200 tiny letters is read whole in one call; long ones stay at the first 60", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "home-"))), dir = join(home, "Letters"); mkdirSync(dir);
  for (let i = 0; i < 200; i++) writeFileSync(join(dir, `${1000 + i}.txt`), `Letter ${i}\nThe garden is dry.\n`);
  const all = (await runFiles({ action: "read", path: "~/Letters" }, { home })).text; assert.match(all, /^ok: 200 documents[^]*Letter 199/); assert.doesNotMatch(all, /Not read|cut/);
  for (let i = 0; i < 200; i++) writeFileSync(join(dir, `${1000 + i}.txt`), "The garden is dry. ".repeat(40));
  assert.match((await runFiles({ action: "read", path: "~/Letters" }, { home })).text, /^ok: 60 documents[^]*Not read: 1060\.txt/);
});
