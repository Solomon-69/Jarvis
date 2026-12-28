// No window ends behind the Dock, also after the Dock was hidden or changed its size (native DockRoom.swift, WindowLayout.swift).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Stage } from "../src/agent/stage.js";

const hasSwift = () => { try { execFileSync("xcrun", ["swiftc", "--version"], { stdio: "ignore" }); return true; } catch { return false; } };

test("windows are lifted off the Dock and follow it when it changes", { skip: process.platform !== "darwin" || !hasSwift() }, () => {
  const dir = mkdtempSync(join(tmpdir(), "dock-"));
  try {
    execFileSync("xcrun", ["swiftc", "-parse-as-library", "-o", join(dir, "checks"), new URL("../native/Sources/OSDNativeSupport/WindowLayout.swift", import.meta.url).pathname, new URL("fixtures/dock-room-checks.swift", import.meta.url).pathname]);
    const out = execFileSync(join(dir, "checks"), { encoding: "utf8" });
    assert.doesNotMatch(out, /WRONG/);
    assert.equal(out.match(/^right/gm).length, 11);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a folder is shown through the helper, which keeps one window; without it the Finder opens it", async () => {
  const ops = [], ran = [], run = (cmd, args, _o, done) => { ran.push([cmd, ...args]); done(null); }, hands = { apart: false };
  const rt = { executor: { op: async (name, args) => { ops.push([name, args.path]); return { opened: true }; } } };
  const stage = new Stage(rt, { on: true, run, hands });
  stage.show("files", { action: "list", path: tmpdir() }, { text: "ok" });
  await stage.last;
  assert.deepEqual([ops, ran], [[["clear_stage", undefined], ["showfolder", tmpdir()]], []]); // the other apps out of the way first (clear-stage.js)
  const old = new Stage({ executor: {} }, { on: true, run, hands });
  old.show("files", { action: "list", path: tmpdir() }, { text: "ok" });
  await old.last;
  assert.deepEqual(ran, [["open", tmpdir()]]);
});
