import test from "node:test";
import assert from "node:assert/strict";
import { loses } from "../src/agent/clear-stage.js";
import { AppLimit } from "../src/agent/app-limit.js";
test("a browser is never quit by the tidying up: its pages, and what a game keeps in one, would be lost", async () => {
  for (const a of [{ id: "com.apple.Safari", name: "Safari" }, { id: "com.google.Chrome", name: "Google Chrome" }, { id: "org.mozilla.firefox", name: "Firefox" }]) {
    assert.match(await loses(a), /always stays/, a.name);
    const asked = [], limit = new AppLimit({ op: async (op) => { asked.push(op); return { yes: true, state: "quit" }; } });
    assert.equal(await limit.close(a), false); assert.deepEqual(asked, []);
  }
  assert.equal(await loses({ id: "com.apple.Maps", name: "Maps" }), null);
});
