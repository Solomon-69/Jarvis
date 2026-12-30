// What closing an app would stop: each exception with a real process, no window and no sound (native Busy.swift).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AppLimit } from "../src/agent/app-limit.js";
import { ClearStage, commandRuns, loses } from "../src/agent/clear-stage.js";

const swift = process.platform === "darwin" && (() => { try { execFileSync("xcrun", ["swiftc", "--version"], { stdio: "ignore" }); return true; } catch { return false; } })();
const skip = !swift && "needs macOS and swiftc", running = [];
let ask, dir;
before(() => {
  if (!swift) return;
  dir = mkdtempSync(join(tmpdir(), "busy-"));
  writeFileSync(join(dir, "main.swift"), 'print(Busy.why(pid: Int32(CommandLine.arguments[1])!) ?? "nothing")\n');
  execFileSync("xcrun", ["swiftc", "-o", join(dir, "busy"), fileURLToPath(new URL("../native/Sources/OSDNativeSupport/Busy.swift", import.meta.url)), join(dir, "main.swift")], { stdio: "ignore" });
  ask = async (cmd, args) => { const p = spawn(cmd, args, { stdio: "ignore", detached: true }); running.push(p); await new Promise((r) => setTimeout(r, 500)); return execFileSync(join(dir, "busy"), [String(p.pid)], { encoding: "utf8" }).trim(); };
});
after(() => { for (const p of running) try { process.kill(-p.pid); } catch { /* ended by itself */ } });

test("nothing going on: it may be closed", { skip }, async () => assert.equal(await ask("/bin/sleep", ["20"]), "nothing"));
test("a call, a film or a recording keeps the Mac awake, also when a helper process does it", { skip }, async () => {
  assert.match(await ask("/usr/bin/caffeinate", ["-i", "-t", "20"]), /keeps the Mac awake/);
  assert.match(await ask("/bin/sh", ["-c", "/usr/bin/caffeinate -i -t 20 & wait"]), /keeps the Mac awake/);
});
test("a download that is not finished", { skip }, async () => {
  assert.match(await ask("/bin/sh", ["-c", `exec 3> '${dir}/film.zip.crdownload'; sleep 20; :`]), /download is not finished/);
  assert.equal(await ask("/bin/sh", ["-c", `exec 3> '${dir}/film.zip'; sleep 20; :`]), "nothing");
});
test("a running command in a terminal", () => { assert.equal(commandRuns("ttys001 S+ npm\n"), true); assert.equal(commandRuns("ttys001 S+ -zsh\n"), false); });
test("what the helper finds is never closed, only hidden, and the reason stands in the log", async () => {
  for (const why of ["something in it is not saved", "sound is coming out of it", "it is listening: a call or a recording", "a download is not finished"]) {
    const asked = [], log = [], limit = new AppLimit({ op: async (op) => { asked.push(op); return { yes: false, why }; }, log: (s) => log.push(s) });
    const stage = new ClearStage({ op: async () => ({ hidden: ["Bench"], apps: [{ name: "Bench", id: "com.example.bench" }] }), why: loses, close: (a) => limit.close(a), timers: { setInterval: () => null, clearInterval() {} } });
    await stage.for("Notes", "write a note");
    assert.deepEqual((await stage.finish()).closed, [], why);
    assert.ok(!asked.includes("quit"), why); assert.ok(log.join().includes(why), why);
  }
});
