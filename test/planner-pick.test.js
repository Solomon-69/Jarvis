// No brain is chosen for the user: without one a task says how to pick one (code no_model). Words never go to a
// service nobody picked (planner-pick.js, runs.js mayHear).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_PROVIDER } from "../src/config.js";
import { RunManager } from "../src/agent/runs.js";
import { plannerName, ownPlanner, isPreset, NO_BRAIN } from "../src/agent/planner-pick.js";
import { modelStatus } from "../src/status.js";
import { Reach } from "../src/agent/reach.js";

const OWN = { name: "my-key", baseUrl: "https://api.example.com/v1", model: "m", apiKey: "sk-test" };
const HERE = { name: "lm", baseUrl: "http://127.0.0.1:1234/v1", model: "vl" };

function rt({ providers = [{ ...DEFAULT_PROVIDER }], provider, agent = {}, explicitProvider } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "osd-pick-"));
  return { cfg: { providers, provider: provider ?? providers[0], agent, logDir: dir, explicitProvider }, log() {}, engine: { x: {} } };
}
const down = () => new Reach(async () => false);
const up = (p) => { const r = new Reach(async () => true); r.mark(p, true); return r; };

test("the shipped preset is recognised; an edited one is the user's own", () => {
  assert.equal(isPreset({ ...DEFAULT_PROVIDER }), true);
  assert.equal(isPreset({ ...DEFAULT_PROVIDER, model: "other" }), false);
  assert.equal(isPreset(OWN), false);
});

test("only the preset and no server: no brain, and the run says how to choose one", async () => {
  const r = rt();
  assert.equal(plannerName(r, {}, down()), NO_BRAIN);
  assert.deepEqual(modelStatus(r).agent, { provider: NO_BRAIN, model: "", kind: "none" });
  const runs = new RunManager(r);
  runs.reach.mark(r.cfg.provider, false);
  const run = runs.start("open the calculator and add 2 and 2");
  await run.closed;
  assert.equal(run.result.ok, false);
  assert.equal(run.result.code, "no_model");
  assert.match(run.result.text, /No brain is connected yet/);
});

test("a brain the user set up decides: own key, a menu pick, a running preset, OPENSKYDIVE_PROVIDER", () => {
  assert.equal(plannerName(rt({ providers: [OWN] }), {}, down()), "my-key");
  assert.equal(plannerName(rt({ providers: [{ ...DEFAULT_PROVIDER }, OWN] }), { provider: "my-key" }, down()), "my-key");
  const p = { ...DEFAULT_PROVIDER };
  assert.equal(plannerName(rt({ providers: [p] }), {}, up(p)), DEFAULT_PROVIDER.name);
  assert.equal(ownPlanner(rt({ explicitProvider: true }).cfg, {}, down()), DEFAULT_PROVIDER.name);
});

test("spoken words are heard by a model on this Mac, or by the one cloud model the user picked, and by no other", () => {
  const runs = new RunManager(rt({ providers: [HERE, OWN], provider: OWN }));
  assert.equal(runs.mayHear(HERE, {}), true);
  assert.equal(runs.mayHear(OWN, { provider: "my-key" }), true);
  assert.equal(runs.mayHear(OWN, { provider: "lm" }), false, "another model was picked");
  assert.equal(runs.mayHear(OWN, { provider: "my-key", decider: "mcp" }), false, "an attached agent decides");
  runs.channel.bridges.push({ id: 1, client: "claude-code/test", write: () => {} });
  assert.equal(runs.mayHear(OWN, {}), false, "Claude is attached, so a stored key hears nothing");
  assert.equal(runs.mayHear(HERE, {}), true);
});

test("a voice take with a cloud key nobody picked for the job calls no server", async () => {
  const seen = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => { seen.push(String(u)); throw new Error("no network in this test"); };
  try {
    const runs = new RunManager(rt({ providers: [HERE, OWN], provider: OWN, agent: { provider: "lm" } }));
    runs.reach.mark(HERE, false);
    await runs.intent("what a lovely afternoon it was yesterday with everyone");
  } finally { globalThis.fetch = real; }
  assert.deepEqual(seen.filter((u) => !/127\.0\.0\.1|localhost/.test(u)), []);
});
