// Many presses in a row by one step (follow, watch, each): from the second one on the app is asked nothing, so a busy page cannot slow them down.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NativeExecutor } from "../src/executor/native.js";
import { fastStep } from "../src/fast/steps.js";

const mac = process.platform === "darwin";
const hasSwift = () => { try { execFileSync("xcrun", ["swiftc", "--version"], { stdio: "ignore" }); return true; } catch { return false; } };

function safari(answer = () => null) {
  const calls = [];
  const client = {
    connected: true, close() {},
    async call(op, args) {
      calls.push(op === "click" && args.known ? "known click" : op); client.args.push(args);
      return answer(op, args) ?? (op === "window" ? { x: 0, y: 33, width: 1470, height: 822, windowId: 7 } : op === "like_next" ? { at: [args.target[0] + 40, 200] } : {});
    },
    args: [],
  };
  const x = new NativeExecutor({}, () => {}, { client, verify: null, canvasClick: null, cdp: null, taps: true, names: { resolve: async (a) => a } });
  x.sizes.set("Safari", { width: 1280, height: 716 }); x.windows.set("Safari", { id: 7, x: 0, y: 33, width: 1470, height: 822 });
  return { x, calls, client };
}
const opts = { target: async (t) => t, on: async () => {} };

test("follow: only the first press goes the full way; after it one look and one press each, and nothing else", { skip: !mac }, async () => {
  const { x, calls, client } = safari();
  assert.equal(await fastStep({ x }, "Safari", { follow: [100, 200], times: 4 }, opts), "pressed it 4 times");
  assert.deepEqual(calls, ["like", "window", "tap", "click", "like_next", "known click", "like_next", "known click", "like_next", "known click"]);
  assert.deepEqual(client.args.at(-1), { app: "Safari", target: [220, 200], known: true, window: 7, size: { width: 1280, height: 716 } });
  assert.ok(client.args[0].known && client.args[4].known, "the looks ask the app nothing either");
});

test("follow: where something of the app lies over the place, the press goes the full way", { skip: !mac }, async () => {
  const { x, calls } = safari((op, args) => (op === "click" && args.known ? { full: true } : null));
  await fastStep({ x }, "Safari", { follow: [100, 200], times: 2 }, opts);
  assert.deepEqual(calls, ["like", "window", "tap", "click", "like_next", "known click", "window", "tap", "click"]);
});

test("a press without a picture before it, and one with a held button, go the full way", { skip: !mac }, async () => {
  const { x, calls } = safari();
  await x.click("Safari", [10, 10], { seen: true, holdMs: 300 }); assert.deepEqual(calls, ["click"]);
  calls.length = 0; x.windows.clear();
  await x.click("Safari", [10, 10], { seen: true }); assert.deepEqual(calls, ["window", "tap", "click"]);
});

test("between two quick presses the window is where they are measured; a moment later it is asked again", { skip: !mac }, async () => {
  const { x, calls } = safari();
  await x.click("Safari", [10, 10], { seen: true });
  assert.deepEqual(await x.windowFrame("Safari"), { x: 0, y: 33, width: 1470, height: 822 }); assert.deepEqual(calls, ["known click"]);
  x.quick.at -= 5000; await x.windowFrame("Safari"); assert.deepEqual(calls, ["known click", "window"]);
});

test("whether something of the app lies over a place (native KnownWindow.swift)", { skip: !mac || !hasSwift() }, () => {
  const dir = mkdtempSync(join(tmpdir(), "known-"));
  try {
    const at = (p) => new URL(p, import.meta.url).pathname;
    execFileSync("xcrun", ["swiftc", "-parse-as-library", "-o", join(dir, "checks"), at("../native/Sources/OSDNativeSupport/KnownWindow.swift"), at("fixtures/known-window-checks.swift")], { stdio: "pipe" });
    const out = execFileSync(join(dir, "checks"), { encoding: "utf8" });
    assert.doesNotMatch(out, /WRONG/); assert.equal(out.match(/^right/gm).length, 8);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
