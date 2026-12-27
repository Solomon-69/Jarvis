// A sentence is offered to the task before it, then to a new one: what was done while they spoke is done once (src/agent/live/index.js goOn).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RunManager } from "../src/agent/runs.js";
import { Engine } from "../src/engine.js";
import { FakeExecutor } from "./fake-llm.js";

for (const k of ["INSTANT", "LIVE", "WHICH"]) process.env[`OPENSKYDIVE_${k}`] = "1"; // off in tests unless asked for

function service() {
  const x = new FakeExecutor(), rt = { cfg: { providers: [], agent: {}, logDir: mkdtempSync(join(tmpdir(), "osd-")) }, run: (fn) => fn(), engine: new Engine(x, null, { pollMs: 20 }), executor: x, log() {} };
  const runs = new RunManager(rt), did = [];
  Object.assign(runs.live, { act: async (_c, words) => { did.push(words); return { ok: true, text: "ok" }; }, understand: null });
  const say = async (...all) => { for (const w of all) { runs.live.heard("k", w, { first: true, quiet: true }); await new Promise((r) => setTimeout(r, 420)); } };
  return { runs, did, say };
}

for (const [words, parts, rest] of [
  ["go to the recipes tab, reload it, then close all the other tabs.", ["go to the recipes tab.", "go to the recipes tab, reload it."], "close all the other tabs"],
  ["scroll down, reload this tab, then close the music tab.", ["scroll down.", "scroll down, reload this tab."], "close the music tab"],
]) {
  test(`done once: ${words}`, { skip: process.platform !== "darwin" }, async () => {
    const { runs, did, say } = service();
    await say(...parts, words);
    assert.equal(did.length, 2, did.join(" | "));
    assert.equal(await runs.said("a task that is gone", words, {}), null);
    assert.equal(runs.start(words).instruction, rest);
  });
}
