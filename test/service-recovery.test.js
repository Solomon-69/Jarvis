// Issue #157: why the service stopped reaches open-skydive.log.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { installCrashLog, recordFatal, fatalSummary, FATAL_PREFIX } from "../src/crash-log.js";

const BIN = fileURLToPath(new URL("../bin/openskydive.js", import.meta.url));
const sink = () => { const s = { text: "", write(t) { s.text += t; return true; } }; return s; };

test("fatalSummary keeps the first line of the message", () => {
  assert.equal(fatalSummary(new TypeError("x is not a function\n  at y")), "TypeError: x is not a function");
  assert.equal(fatalSummary("plain"), "plain");
  assert.equal(fatalSummary(new Error("a".repeat(500))).length, 200);
});

test("an uncaught error is written to open-skydive.log and stderr, then the process exits 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "osd-crash-"));
  const proc = new EventEmitter();
  const err = sink();
  const exits = [];
  installCrashLog({ logDir: dir, proc, stderr: err, exit: (c) => exits.push(c) });
  proc.emit("unhandledRejection", new Error("socket hang up"));
  proc.emit("uncaughtException", new Error("second"), "uncaughtException"); // written once
  assert.deepEqual(exits, [1]);
  const log = readFileSync(join(dir, "open-skydive.log"), "utf8");
  assert.match(log, /app: stopped by unhandledRejection: Error: socket hang up/);
  assert.doesNotMatch(log, /second/);
  assert.equal(err.text, `${FATAL_PREFIX} Error: socket hang up\n`);
});

test("recordFatal survives a log folder it cannot write", () => {
  const file = join(mkdtempSync(join(tmpdir(), "osd-crash-")), "a-file");
  writeFileSync(file, "");
  const err = sink();
  recordFatal(new Error("boom"), "startup", { logDir: join(file, "sub"), stderr: err });
  assert.match(err.text, /boom/);
});

test("a real service process that throws logs the reason and exits 1 (not swallowed)", () => {
  const dir = mkdtempSync(join(tmpdir(), "osd-crash-"));
  const script = join(dir, "boom.mjs");
  writeFileSync(script, `import { installCrashLog } from ${JSON.stringify(new URL("../src/crash-log.js", import.meta.url).href)};
installCrashLog({ logDir: ${JSON.stringify(dir)} });
setTimeout(() => Promise.reject(new Error("late failure")), 10);
setTimeout(() => console.log("still running"), 200);`);
  const r = spawnSync(process.execPath, [script], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.stdout, /still running/);
  assert.match(r.stderr, /open-skydive: fatal: Error: late failure/);
  assert.match(readFileSync(join(dir, "open-skydive.log"), "utf8"), /stopped by unhandledRejection: Error: late failure/);
});

async function signedInCfg() {
  const fake = await fakeAccountServer({ plan: "pro" }).start();
  fakes.push(fake);
  const dir = mkdtempSync(join(tmpdir(), "osd-offline-"));
  writeFileSync(join(dir, "open-skydive.log"), "line one\nauthorization: Bearer abcdefghijklmnopqrstuvwxyz\n");
  const cfg = { account: { api: fake.base, file: join(dir, "account.json") }, providers: [], logDir: dir, executor: {} };
  const account = new Account({ cfg, port: 18950, deps: { playbookDir: join(dir, "playbooks") } });
  const { url } = account.login();
  const back = new URL((await fetch(url, { redirect: "manual" })).headers.get("location"));
  await account.callback(back.searchParams);
  return { fake, cfg, dir };
}

