// "Check this Mac": times that lie over each other count once, nothing private stands in the page, and a missing answer is no zero.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CheckMac, REQUESTS, covered, inside, middle, reportText } from "../src/telemetry/check-mac.js";

test("two tools at once count once; the middle leaves out what gave no answer", () => {
  assert.equal(covered([[0, 100], [50, 150], [200, 210]]), 160); assert.equal(covered([]), 0);
  assert.equal(inside([[0, 40], [90, 130], [300, 400]], [[20, 100], [120, 200]]), 40, "only what the Mac did during the steps");
  assert.equal(middle([3, 1, NaN, 2]), 2); assert.equal(middle([NaN]), null);
});

test("a whole check: ten requests, a page on the disk, no answer is written down", async () => {
  const dir = mkdtempSync(join(tmpdir(), "check-test-")), asked = [];
  const runs = { subs: new Set(), active: null, stop() {}, deciderInfo: () => ({ delegating: false, provider: "on-this-mac", providers: [{ name: "on-this-mac", model: "Qwen3.5 4B", kind: "local" }], claude: "ready", claude_effort: "medium", bridges: [{ active: true, model: "Claude Sonnet 5.6" }] }),
    start(words) { asked.push(words); const run = { id: String(asked.length), result: null, brain: asked.length === 1 ? { name: "instant", model: "instant" } : { name: "on-this-mac", model: "Qwen3.5 4B" } }; setTimeout(() => { for (const s of runs.subs) s({ type: "status", run_id: run.id, state: "planning", message: "turn 2" }); for (const state of ["started", "done"]) for (const s of runs.subs) s({ type: "tool", run_id: run.id, name: "act", state }); run.result = { ok: true, text: "SECRET ANSWER" }; }, 5); return run; } };
  const x = { ax: async () => "12 button 7", capture: async () => ({}), click: async () => {} };
  const real = globalThis.fetch; globalThis.fetch = async () => { throw new Error("no net"); };
  try {
    const c = new CheckMac({ rt: { engine: { x } }, runs, voice: { hearOnce: async () => "" }, version: "2.1", folder: dir });
    assert.equal(c.begin({ drawing: { fps: 60, worst: 17 } }).running, true);
    while (c.state.running) await new Promise((ok) => setTimeout(ok, 20));
    assert.equal(c.state.error, null); const page = readFileSync(c.state.file, "utf8");
    assert.ok(asked.length >= REQUESTS.length - 2); assert.match(page, /AI chosen\s+Qwen3\.5 4B/); assert.match(page, /ON THIS MAC ITSELF/); assert.match(page, /by on-this-mac \(Qwen3\.5 4B\)/); assert.match(page, /What time is it\?.*by Jarvis alone, no AI/); assert.doesNotMatch(page, /by turn/); assert.match(page, /AI \S+ s, Mac \S+ s, app \S+ s/); assert.match(page, /Internet, Apple\s+no answer/); assert.match(page, /60 pictures a second/); assert.match(page, /Hearing\s+no answer/);
    assert.doesNotMatch(page, /SECRET|@/);
  } finally { globalThis.fetch = real; rmSync(dir, { recursive: true, force: true }); }
});

test("while a task runs, no check begins", () => {
  const c = new CheckMac({ rt: {}, runs: { active: { result: null } }, voice: null, version: "2.1" });
  assert.equal(c.begin().error, "busy"); assert.equal(c.state.running, false); assert.equal(typeof reportText, "function");
});
