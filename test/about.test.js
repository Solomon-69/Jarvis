import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aboutAnswer, news } from "../src/agent/about.js";

const all = [{ version: "2.1", line: "It sings.", changes: ["It dances."] }, { version: "2.0", line: "It talks.", changes: [] }];

test("what's new is answered from the list, for the version that runs", () => {
  for (const q of ["What's new?", "Jarvis, what is new?", "what’s new in this version", "What changed in the last update?", "so what's new"]) assert.equal(aboutAnswer(q, "2.0", all), "New in version 2.0: It talks.");
  assert.equal(aboutAnswer("what's new", "9.9", all), "New in version 2.1: It sings. It dances.");
});
test("which version", () => { assert.equal(aboutAnswer("What version are you?", "2.0", all), "I am version 2.0."); });
test("other questions go to the model", () => { for (const q of ["What's new in Paris?", "what's new on Netflix", "What changed in the contract?", "which version of Word is this"]) assert.equal(aboutAnswer(q, "2.0", all), null); });
test("the shipped list is whole", () => { assert.ok(news().length > 1); for (const n of news()) assert.ok(/^\d+\.\d$/.test(n.version) && n.line.endsWith(".") && Array.isArray(n.changes)); });
test("the version to be built is in the list or the one before is", () => {
  const v = /^VERSION=([\d.]+)/m.exec(readFileSync(new URL("../tools/version.sh", import.meta.url), "utf8"))[1];
  assert.ok(news().some((n) => n.version === v));
});

test("the version and what is new, asked in one sentence", () => {
  const all = [{ version: "1.9", line: "A pointer.", changes: ["A name."] }];
  assert.equal(aboutAnswer("What version are you, and what is new in it?", "1.9", all), "I am version 1.9. New in version 1.9: A pointer. A name.");
  assert.equal(aboutAnswer("What version are you and what is the weather?", "1.9", all), null);
});
