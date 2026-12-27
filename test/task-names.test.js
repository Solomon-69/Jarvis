// The names of a task's files and folders are listened for (src/voice/task-names.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { TaskNames, namesIn } from "../src/voice/task-names.js";

test("names come from what a tool was given and from the list of a folder", () => {
  assert.deepEqual(namesIn({ type: "tool", state: "started", name: "files", args: { action: "list", path: "Documents/Jarvis Test parade" } }), ["Jarvis Test parade"]);
  assert.deepEqual(namesIn({ type: "tool", state: "started", name: "act", args: { app: "QuickTime Player", steps: [{ choose: "~/Documents/Jarvis Test parade/balloons.mov" }, { save: { name: "Summer_parade film.mov", folder: "~/x" } }] } }), ["balloons", "Summer parade film"]);
  assert.deepEqual(namesIn({ type: "tool", state: "done", name: "files", note: "ok: /Users/a/Documents/Jarvis Test parade (3 items):\ndrums.mov\nhorses.mov\n12345.mov" }), ["drums", "horses"]);
  const t = new TaskNames();
  assert.equal(t.see({ type: "tool", state: "started", args: { title: "Hospital shift" } }), true);
  assert.equal(t.see({ type: "tool", state: "started", args: { title: "Hospital shift" } }), false);
  assert.equal(t.see({ type: "final", text: "Done" }), false);
  assert.deepEqual(t.list, ["Hospital shift"]);
});
