// Claude Dive's race course, 27 Dec 2026: "Saved" was said of a note the page had refused, and rule 131 of a handbook was not there to read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { refusal } from "../src/fast/refusal.js";
import { findRows, slimRows } from "../src/fast/slim.js";

test("a refusal after a press is read before anything is said", () => {
  const save = [{ click: "Save" }], now = (text, over) => ({ text: `new or changed:\n${text}`, whole: false, same: false, ...over });
  assert.match(refusal(save, now("Not saved. Notes must end with your initials in brackets, for example (JB).\n12 button \"OK\"")), /^Not saved/);
  assert.match(refusal([{ type: "x" }, { key: "Return" }], now("Please enter a valid date")), /^Please/);
  assert.equal(refusal(save, now("Saved ✓")), null);
  assert.equal(refusal(save, now("Your order is saved and sent")), null);
  assert.equal(refusal([{ type: "the oven failed", into: "Note" }, { click: "Save" }], now("12 text field \"Note\" = \"the oven failed\"\nSaved")), null);
  assert.equal(refusal([{ scroll: { target: 3 } }], now("Not saved")), null);
  assert.equal(refusal(save, now("How errors failed us, an essay", { whole: true })), null);
});

test("a long run of plain text is read to its end", () => {
  const tree = ["Window: \"Handbook\", App: Safari.", "0 standard window Handbook", ...Array.from({ length: 150 }, (_, i) => `\t${i + 1} text Value: ${i + 1}. Members may change their address by writing to the office.${i === 130 ? " The gate code for visitors is HARBOR-42." : ""}`)].join("\n");
  const rows = slimRows(tree);
  assert.match(findRows(rows, "gate|visitor", 1500, { value: true }), /HARBOR-42/);
  assert.ok(rows.rows.every((r) => r.text.length <= 400));
});

test("a stuttered ending of an address is heard once", async () => {
  const { Spoken } = await import("../src/voice/spoken.js");
  const said = [], s = new Spoken({ decode: () => "", result: (t) => said.push(t) });
  s.got("Go to humanbenchmark.com.com.com.com and do the aim trainer", false, 0, 0);
  s.got("Go to www.example.co.uk", false, 0, 0);
  assert.deepEqual(said, ["Go to humanbenchmark.com and do the aim trainer", "Go to www.example.co.uk"]);
});
