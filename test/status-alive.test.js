// The circle at the top rests after 25 s without a word of a task (HUDModel followOther): a task that goes on silently, like a drawing, has to give a sign (30 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RunManager } from "../src/agent/runs.js";

const rest = (ms) => new Promise((ok) => setTimeout(ok, ms));

test("a silent task says that it goes on, until its end and no longer", async () => {
  const runs = new RunManager({ cfg: { agent: {}, logDir: mkdtempSync(join(tmpdir(), "osd-")) }, log() {} }), got = [];
  runs.beatMs = 15;
  runs.subscribe((e) => got.push(e.state ?? e.type));
  const run = { result: null };
  runs.runs.set("one", run);
  runs.publish({ type: "tool", run_id: "one", state: "started", name: "draw_picture", args: { subject: "a tiger" } });
  await rest(80);
  assert.ok(got.filter((s) => s === "alive").length >= 3, got.join(" "));
  run.result = { ok: true };
  runs.publish({ type: "final", run_id: "one", ok: true, text: "Here it is." });
  const then = got.length;
  await rest(60);
  assert.equal(got.length, then);
  assert.ok(!runs.events.some((e) => e.state === "alive"), "the signs are not kept");
});

test("the signs come well within the time after which the circle rests, and change no words there", () => {
  const app = readFileSync(new URL("../app/Sources/OpenSkydive/HUDModel+Events.swift", import.meta.url), "utf8"), runs = readFileSync(new URL("../src/agent/runs.js", import.meta.url), "utf8");
  const quiet = Number(/otherQuiet = Task[\s\S]*?\.seconds\((\d+)\)/.exec(app)[1]) * 1000, beat = Number(/BEAT_MS = ([\d_]+)/.exec(runs)[1].replace("_", ""));
  assert.ok(beat * 2 < quiet);
  assert.ok(app.indexOf('"alive"') > app.indexOf("followOther(event)\n"));
});
