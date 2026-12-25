import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TraceLog, dayOf } from "../src/telemetry/traces.js";
import { tracesCommand, findTrace } from "../src/telemetry/cli.js";

const SECRETS = ["删除相册最后一张照片", "王小明", "/Users/alice", "hunter2", "Invoice"];
const tick = () => new Promise((r) => setImmediate(r));
const jsonl = (f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const ID = "11111111-2222-4333-8444-555555555555";

// One built-in run as RunManager.publish sends it.
function play(tr, run) {
  const e = (x) => tr.event({ run_id: run.id, t: Date.now(), ...x });
  e({ type: "status", state: "planning" });
  e({ type: "text", delta: "先看看 " });
  e({ type: "text", delta: "Photos" });
  e({ type: "tool", name: "observe", args: { app: "com.apple.Photos" }, state: "started" });
  e({ type: "tool", name: "observe", state: "done", ms: 120, note: "ok: state of Photos follows 王小明" });
  e({ type: "turn", n: 1, ms: 900, first_token_ms: 300, tool_calls: ["observe"] });
  e({ type: "tool", name: "press_key", args: { app: "com.apple.Photos", key: "cmd+Delete" }, state: "started" });
  e({ type: "tool", name: "press_key", state: "failed", ms: 40, note: "error: no element \"Invoice\" in /Users/alice" });
  e({ type: "turn", n: 2, ms: 700, first_token_ms: 200, tool_calls: ["press_key"] });
  run.result = { ok: true, state: "done", turns: 3, tool_calls: 2, ms: 2500 };
  e({ type: "final", ok: true, text: "已删除 hunter2", turns: 3, tool_calls: 2, ms: 2500 });
}

test("traces: a run's events, header and index land locally with the user's words", async () => {
  const dir = mkdtempSync(join(tmpdir(), "osd-traces-"));
  const run = { id: ID, instruction: SECRETS[0], provider: "lm", threadId: "t1" };
  const tr = new TraceLog({ dir, lookup: (id) => id === ID ? { instruction: run.instruction, provider: run.provider, model: "vl", thread_id: "t1", kind: "agent", result: run.result } : null, info: { app_version: "9.9.9" } });
  play(tr, run);
  await tick();
  const [index] = jsonl(join(dir, "index.jsonl"));
  assert.equal(index.run_id, ID);
  assert.equal(index.instruction, SECRETS[0]);
  assert.deepEqual(index.apps, ["com.apple.Photos"]);
  const lines = jsonl(join(dir, index.file));
  assert.equal(lines[0].type, "run_start");
  assert.equal(lines[0].instruction, SECRETS[0]);
  assert.equal(lines[0].model, "vl");
  assert.ok(lines.some((l) => l.type === "text" && l.text === "先看看 Photos" && l.turn === 1));
  assert.ok(lines.some((l) => l.type === "tool" && l.state === "failed" && /Invoice/.test(l.note)));
  assert.equal(lines.at(-1).type, "final");
  assert.equal(findTrace(dir, ID.slice(0, 8)), join(dir, index.file));
  const out = [];
  assert.equal(tracesCommand({ traces: dir }, ["show", ID.slice(0, 8)], (s) => out.push(s)), 0);
  assert.ok(out.some((s) => /press_key failed/.test(s)));
});

test("traces: old day folders are pruned", () => {
  const dir = mkdtempSync(join(tmpdir(), "osd-traces-"));
  for (const d of ["2020-01-01", dayOf(new Date())]) { mkdirSync(join(dir, d)); writeFileSync(join(dir, d, "x.jsonl"), "{}\n"); }
  new TraceLog({ dir }).prune();
  assert.deepEqual(readdirSync(dir), [dayOf(new Date())]);
});

test("traces: the status after final stays in the run's file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "osd-traces-"));
  const run = { id: ID };
  const tr = new TraceLog({ dir, lookup: () => ({ instruction: "x", result: run.result }) });
  play(tr, run);
  tr.event({ run_id: ID, t: Date.now(), type: "status", state: "done" });
  await tick();
  const files = readdirSync(join(dir, dayOf(new Date())));
  assert.equal(files.length, 1);
  assert.equal(jsonl(join(dir, dayOf(new Date()), files[0])).at(-1).state, "done");
  assert.equal(jsonl(join(dir, "index.jsonl")).length, 1);
});

