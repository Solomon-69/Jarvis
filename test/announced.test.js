// "Let's write a little note." and a breath: what it is to say comes next (src/agent/intent.js announced).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { announced } from "../src/agent/intent.js";

test("an announcement waits for what it is about", () => {
  for (const t of ["Let's write a little note.", "write a little note", "I want to make a table.", "Okay, so I'd like to write a letter", "Could you write me an email?", "Open Notes. Let's make a list.", "write a little note. It's for my neighbour, whose name is Paul.", "write me an email? It's to the library"]) assert.ok(announced(t), t);
  for (const t of ["Write a note that says hello", "Make a new note", "Create a new document", "Write a poem", "Write a note to Paul", "Let's write a little note about whales", "Open Notes", "Write a list of three fruits", "Let's go", "Let's write a note. It's for Paul. Thank him for the plants"]) assert.ok(!announced(t), t);
});
test("the app and the agent know the same words", () => {
  const body = (s, from) => s.slice(s.indexOf(from)).match(/let's\|let us.*?spreadsheet\)/)[0];
  assert.equal(body(readFileSync(new URL("../app/Sources/OpenSkydive/SpeechInput+Pause.swift", import.meta.url), "utf8"), "static let announced"), body(readFileSync(new URL("../src/agent/intent.js", import.meta.url), "utf8"), "const ANNOUNCED"));
});
