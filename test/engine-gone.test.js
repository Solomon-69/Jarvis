import { test } from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine.js";

const closed = { ax: async () => { throw new Error("native ax: not-found: no accessible window for Microsoft PowerPoint"); } };

test("a question that went away together with the app's last window is gone (PowerPoint, 27 Dec 2026: taken for a failure)", async () => {
  const e = new Engine(closed, {}, {});
  assert.match(await e.until("Microsoft PowerPoint", { ax_absent: "Want to save your changes" }, null, 500), /^held/);
});

test("words waited for in an app without a window are not there", async () => {
  const e = new Engine(closed, {}, {});
  await assert.rejects(e.until("Microsoft PowerPoint", { ax_contains: "Slide 1" }, null, 300), /no accessible window/);
});
