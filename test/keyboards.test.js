// A shortcut is a letter, not a place: on real layouts of macOS, none of them switched on (30 Dec 2026: cmd+a by its English place quit Safari on a French one).
import { test } from "node:test";
import assert from "node:assert/strict";
import { keyFor, readLayout } from "../src/executor/layout.js";
import { parseKey } from "../src/executor/front-input.js";

const skip = process.platform !== "darwin" && "needs macOS", CMD = 0x100000;
const types = (table, code, shift) => Object.entries(table.command).find(([, k]) => k[0] === code && k[1] === shift)?.[0];
for (const name of ["British", "US", "French", "German", "Dvorak"]) test(`every shortcut is the letter that was meant: ${name}`, { skip }, async () => {
  const table = await readLayout(name);
  assert.ok(table, "macOS has this layout");
  for (const ch of "abcdefghijklmnopqrstuvwxyz0123456789,.-") {
    const [code, shift] = keyFor(ch, table, { command: true });
    assert.equal(types(table, code, shift), ch, `cmd+${ch}`);
    if (ch !== "q") assert.notEqual(types(table, parseKey(`cmd+${ch}`, table)[0], 0), "q", `cmd+${ch} must never quit`);
  }
});
test("where the English places would quit the app or close the window", { skip }, async () => {
  const french = await readLayout("French"), british = await readLayout("British");
  assert.deepEqual([types(french, 0, 0), types(french, 6, 0)], ["q", "w"]);
  assert.deepEqual(parseKey("cmd+a", french), [12, CMD]); assert.deepEqual(parseKey("cmd+z", french), [13, CMD]);
  assert.deepEqual(parseKey("cmd+a", british), [0, CMD]); assert.deepEqual(parseKey("cmd+z", british), [6, CMD]);
});
test("the keyboard chosen now can be read, and no layout means no key", { skip }, async () => {
  const now = await readLayout(); assert.equal(types(now, ...keyFor("a", now, { command: true })), "a");
  assert.throws(() => parseKey("cmd+a", null), /could not be read/);
});
