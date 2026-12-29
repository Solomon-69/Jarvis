// While the person clicks in an app of their own, nothing Jarvis opens comes up over it: no call of macOS's `open` may forget that.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { hands, openBehind } from "../src/hands.js";

test("behind the person's own app, in front otherwise", () => {
  hands.fresh(); hands.set({ on: false });
  assert.deepEqual(openBehind(["dict://word"]), ["dict://word"]);
  hands.set({ on: true, kind: "click", front: ["TextEdit"] });
  assert.deepEqual(openBehind(["dict://word"]), ["-g", "dict://word"]); assert.deepEqual(openBehind(["-g", "x"]), ["-g", "x"]);
  hands.set({ on: false }); assert.deepEqual(openBehind(["-R", "f"]), ["-g", "-R", "f"], "they let go a moment ago");
  hands.fresh(); assert.deepEqual(openBehind(["-R", "f"]), ["-R", "f"], "a new request");
});

test("every call of `open` in the agent stays behind, or says why it may not", () => {
  const root = new URL("../src/agent/", import.meta.url).pathname, MAY = /^stage\.js|file\("open"|!hands\.apart|ScreenSaverEngine|"-a", "Apps"|show \? \[\] : \["-g"\]/;
  const all = readdirSync(root, { recursive: true }).filter((f) => f.endsWith(".js")).flatMap((f) => readFileSync(join(root, f), "utf8").split("\n").filter((l) => /\("(?:\/usr\/bin\/)?open", /.test(l)).map((l) => `${f}: ${l.trim()}`));
  assert.ok(all.length > 10);
  assert.deepEqual(all.filter((l) => !/openBehind\(|\["-g"/.test(l) && !MAY.test(l)).map((l) => l.slice(0, 160)), []);
});
