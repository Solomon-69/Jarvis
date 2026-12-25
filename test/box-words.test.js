import test from "node:test";
import assert from "node:assert/strict";
import { answerBox, meantButton } from "../src/agent/box-words.js";

const disk = { id: "1", app: "com.apple.UnmountAssistantAgent", kind: "system", signer: "apple", title: "", text: "The disk was not ejected", buttons: ["Try Again", "Cancel", "Force Eject…"] };
const save = { id: "2", app: "com.apple.TextEdit", kind: "app", signer: "apple", title: "", text: "Do you want to keep this document?", buttons: ["Save", "Cancel", "Don’t Save"] };
const press = (words, ...open) => meantButton(words, open)?.button ?? null;

test("words that plainly mean one button of an open box find it", () => {
  assert.equal(press("force eject it", disk), "Force Eject…");
  assert.equal(press("There is a box about the disk HERONDISK. Force eject it.", disk), "Force Eject…");
  assert.equal(press("close that box", disk), "Cancel");
  assert.equal(press("Close the box about the disk HERONDISK, press Cancel", disk), "Cancel");
  assert.equal(press("press Don't Save", save), "Don’t Save");
});

test("anything else is left to the agent", () => {
  assert.equal(press("don't press force eject", disk), null);
  assert.equal(press("close the box and open Notes", disk), null);
  assert.equal(press("save", save), null);
  assert.equal(press("close the box", disk, save), null);
  assert.equal(press("what does the box say", disk), null);
  assert.equal(press("press Save", { ...save, password: true }), null);
  assert.equal(press("write a long letter to the harbour about the disk that I could not eject yesterday evening", disk), null);
});

test("the task ends without the agent when the press worked, and goes to it when it did not", async () => {
  const run = (isError) => ({ rt: { engine: { x: { popups: async () => [disk] } } }, instruction: "force eject it", inbox: [], done: null, calls: [],
    async execute(name, args) { this.calls.push([name, args.button]); return { isError }; }, finish(ok, text) { this.done = [ok, text]; } });
  const good = run(false), bad = run(true);
  assert.equal(await answerBox(good), true);
  assert.deepEqual([good.calls, good.done], [[["system_popup", "Force Eject…"]], [true, "Pressed “Force Eject”; the box is closed."]]);
  assert.equal(await answerBox(bad), false);
  assert.equal(bad.done, null);
});
