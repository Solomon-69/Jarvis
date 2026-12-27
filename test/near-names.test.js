// A folder or a file heard a little differently is answered with what is there, the likest first (src/rules/near-names.js).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { nearNames, notThere } from "../src/rules/near-names.js";
import { exec } from "../src/agent/native-tools/sh.js";

const home = mkdtempSync(join(tmpdir(), "near-")), D = join(home, "Documents");
for (const f of ["Mum's seventieth", "Lake trip", "Kitchen papers", "Häuser", "Taxes 2026"]) mkdirSync(join(D, f), { recursive: true });
mkdirSync(join(home, "Desktop", "Wedding speech"), { recursive: true }); writeFileSync(join(D, "Lake trip", "hut prices.txt"), "x"); writeFileSync(join(D, "Mum's list.txt"), "x");

test("the folder that was meant comes first", () => {
  for (const [heard, meant] of [["Mum70th", "Mum's seventieth"], ["Mums 70th", "Mum's seventieth"], ["Laketrip", "Lake trip"], ["Kitchen paper", "Kitchen papers"], ["Hauser", "Häuser"], ["Wedding speach", "Wedding speech"]]) assert.equal(basename(nearNames(join(D, heard), { home, folders: true })[0] ?? ""), meant, heard);
});
test("files too, in their own folder; and nothing is offered for a name that is like none", () => {
  assert.equal(basename(nearNames(join(D, "Lake trip", "hot prices.txt"), { home })[0]), "hut prices.txt");
  assert.deepEqual(nearNames(join(D, "Violin lessons"), { home, folders: true }), []);
  assert.equal(notThere("folder", join(D, "Violin lessons"), { home, folders: true }), `error: folder not found: ${join(D, "Violin lessons")}`);
  assert.match(notThere("folder", join(D, "Mum70th"), { home, folders: true }), /misheard; there is: .*Mum's seventieth/);
  assert.ok(nearNames(join(home, "nowhere", "at all"), { home }).length === 0);
});
test("a command stopped for its time gives what has come till then", async () => {
  assert.equal(await exec("/bin/sh", ["-c", "echo one; exec sleep 5"], { timeout: 300, part: "… stopped" }), "one\n… stopped");
  await assert.rejects(exec("/bin/sh", ["-c", "echo one; exec sleep 5"], { timeout: 300 }));
});
