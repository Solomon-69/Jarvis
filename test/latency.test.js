// The timing of everyday requests, without any words (src/telemetry/latency.js).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Latency } from "../src/telemetry/latency.js";

test("one line for a request: when it began, acted and was done, and never what was said", () => {
  const dir = mkdtempSync(join(tmpdir(), "lat-")); let t = 1000; const l = new Latency({ dir, now: () => t });
  l.heard(); t = 1200; const at = (e) => l.see({ run_id: "r", t, ...e });
  at({ type: "status", state: "planning", message: "my secret plan" }); t = 1500; at({ type: "tool", state: "started", name: "open_app", args: { app: "Diary" } }); t = 1900; at({ type: "tool", state: "done", name: "open_app", note: "Diary is open" });
  t = 2000; at({ type: "final", ok: true, text: "Your diary is open." });
  const line = readFileSync(join(dir, "latency.jsonl"), "utf8"), r = JSON.parse(line);
  assert.deepEqual([r.heard, r.first, r.done, r.tools, r.how, r.slow], [200, 300, 800, 1, "at once", [["open_app", 400]]]);
  assert.ok(!/diary|secret/i.test(line)); assert.equal(l.runs.size, 0);
});
