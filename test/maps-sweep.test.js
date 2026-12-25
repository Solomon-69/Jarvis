import assert from "node:assert/strict";
import { test } from "node:test";
import { onlyOpen, openedBefore, sweep } from "../src/maps/sweep.js";

test("an app counts as opened before only with a last use and the person's yes to the download question", () => {
  const day = "2026-12-01 10:00:00 +0000";
  assert.equal(openedBefore(day, null), true);
  assert.equal(openedBefore(day, "01c3;6af8eb5d;Safari;X"), true);
  assert.equal(openedBefore(day, "0181;6b2d7f6b;;X"), false);
  assert.equal(openedBefore("(null)", null), false);
  assert.equal(openedBefore(null, null), false);
});

test("learning never opens an app for the first time, nor Premiere", async () => {
  const asked = [];
  const n = await sweep({}, { list: [{ id: "com.example.never", name: "Never", path: "/nowhere/Never.app", version: "1" }], quit: async () => assert.fail("opened"), opens: true, before: async (p) => { asked.push(p); return false; } });
  assert.equal(n, 0);
  assert.equal(await sweep({}, { list: [{ id: "com.example.shut", name: "Shut", path: "/nowhere/Shut.app", version: "1" }], before: async () => assert.fail("considered opening it") }), 0);
  assert.deepEqual(asked, ["/nowhere/Never.app"]);
  assert.equal(onlyOpen({ id: "com.adobe.PremierePro.27", name: "Adobe Premiere Pro 2027" }), true);
});
