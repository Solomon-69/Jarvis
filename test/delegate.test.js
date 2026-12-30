import { test } from "node:test";
import assert from "node:assert/strict";
import { View } from "../src/fast/view.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RunManager } from "../src/agent/runs.js";
import { DelegateRun } from "../src/agent/delegate.js";
import { modelStatus } from "../src/status.js";
import { claudeArgs, writeConfig, extractModel, configuredFull, configuredClaudeEffort } from "../src/channel/launch.js";
import { readFileSync } from "node:fs";

// A runtime whose act waits until aborted (or `release` is called), recording each call.
function fakeRuntime(agent = {}) {
  const provider = { name: "local", baseUrl: "http://127.0.0.1:1/v1", model: "m" };
  const calls = [];
  let release;
  const rt = {
    cfg: { provider, providers: [provider], agent, logDir: mkdtempSync(join(tmpdir(), "osd-")) },
    engine: { x: {} }, log() {}, calls,
    release: () => release?.(),
    async call(name, args, client, hooks = {}) {
      calls.push({ name, args, client });
      if (name !== "act") return { content: [{ type: "text", text: "1 AXButton \"7\"" }] };
      await new Promise((ok, fail) => {
        release = ok;
        hooks.signal?.addEventListener("abort", () => fail(hooks.signal.reason), { once: true });
      }).catch((e) => { throw e; });
      return { content: [{ type: "text", text: JSON.stringify({ ok: true, state: "" }) }] };
    },
  };
  return rt;
}

function attach(runs) {
  const sent = [];
  runs.channel.bridges.push({ id: 1, client: "claude-code/test", write: (m) => sent.push(m) });
  return sent;
}

const events = (runs) => { const out = []; runs.subscribe((e) => out.push(e)); return out; };
const tick = () => new Promise((ok) => setTimeout(ok, 5));
// The channel's waits use unref'd timers; Node 20's test runner cancels a test whose only pending
// work is such a timer, so a run's end is awaited with a ref'd timer alive.
const held = async (p) => { const t = setInterval(() => {}, 1000); try { return await p; } finally { clearInterval(t); } };

test("with an attached agent, the command bar's words go to it and its reply ends the run", async () => {
  const rt = fakeRuntime();
  const runs = new RunManager(rt);
  const sent = attach(runs);
  const ev = events(runs);
  const run = runs.start("open Calculator", { context: { app_name: "Notes" } });
  assert.ok(run instanceof DelegateRun);
  await tick();
  assert.equal(sent[0].type, "task");
  assert.equal(sent[0].run_id, run.id);
  assert.match(sent[0].text, /\[Pointer: over Notes\]\nopen Calculator/);
  const obs = await runs.channel.call("observe", { app: "Calculator" });
  assert.equal(obs.content[0].text, "1 AXButton \"7\"");
  assert.equal(rt.calls[0].client, "claude-code-channel");
  const r = await runs.channel.call("reply", { run_id: run.id, text: "Calculator is open." });
  assert.equal(r.isError, undefined);
  await held(run.closed);
  const final = ev.find((e) => e.type === "final");
  assert.deepEqual([final.ok, final.text, final.run_id], [true, "Calculator is open.", run.id]);
  assert.ok(ev.some((e) => e.type === "tool" && e.name === "observe" && e.state === "done"));
  assert.equal(modelStatus(rt, {}, runs.channel).agent.kind, "mcp");
});

test("a steer aborts the act in flight and reaches the agent as that act's result", async () => {
  const rt = fakeRuntime();
  const runs = new RunManager(rt);
  attach(runs);
  const run = runs.start("compute 100+1");
  await tick();
  const act = runs.channel.call("act", { app: "Calculator", steps: [{ type: "100+1=" }] });
  await tick();
  runs.steer(run.id, "no, 7*7 instead");
  const res = await act;
  assert.equal(res.isError, true);
  assert.match(res.content[0].text, /interrupted: steered by the user/);
  assert.match(res.content[0].text, /no, 7\*7 instead/);
  assert.equal(run.result, undefined);
});

test("a reply with unread corrections keeps the run open until the agent replies again", async () => {
  const runs = new RunManager(fakeRuntime());
  attach(runs);
  const run = runs.start("type hello");
  await tick();
  runs.steer(run.id, "make it bye");
  const first = await runs.channel.call("reply", { run_id: run.id, text: "Typed hello." });
  assert.match(first.content[0].text, /make it bye/);
  assert.equal(run.result, undefined);
  await runs.channel.call("reply", { run_id: run.id, text: "Typed bye." });
  assert.equal(run.result.text, "Typed bye.");
});

test("stop ends the run and refuses the agent's later calls for it", async () => {
  const rt = fakeRuntime();
  const runs = new RunManager(rt);
  attach(runs);
  const run = runs.start("long task");
  await tick();
  const act = runs.channel.call("act", { app: "Calculator", steps: [] });
  await tick();
  runs.stop(run.id);
  assert.equal(run.result.state, "stopped");
  assert.match((await act).content[0].text, /stopped this task/);
  const again = await runs.channel.call("reply", { run_id: run.id, text: "done" });
  assert.equal(again.isError, true);
});

test("decider: auto without an agent and local use the built-in planner; mcp without an agent fails clearly", async () => {
  const auto = new RunManager(fakeRuntime());
  auto.reach.mark(auto.rt.cfg.provider, true); // its local model server is running
  assert.equal(auto.channel.delegates({}), false);
  assert.equal(new RunManager(fakeRuntime()).channel.delegates({ decider: "local" }), false);
  const strict = new RunManager(fakeRuntime({ decider: "mcp" }));
  const run = strict.start("anything");
  assert.ok(run instanceof DelegateRun);
  await held(run.closed);
  assert.equal(run.result.code, "no_agent");
  assert.match(run.result.text, /No agent is connected/);
});

test("jarvis claude loads only the channel bridge and pre-allows its tools", () => {
  const a = claudeArgs("/x/mcp.json", ["--model", "opus"]);
  assert.deepEqual(a.slice(0, 5), ["--mcp-config", "/x/mcp.json", "--strict-mcp-config", "--dangerously-load-development-channels", "server:jarvis"]);
  assert.match(a[6], /mcp__jarvis__act/);
  assert.deepEqual(a.slice(-2), ["--model", "opus"]);
});

test("a call that starts while a correction is unread is not run and returns the correction", async () => {
  const rt = fakeRuntime();
  const runs = new RunManager(rt);
  attach(runs);
  const run = runs.start("compute 100+1");
  await tick();
  runs.steer(run.id, "7*7 instead");
  const res = await runs.channel.call("act", { app: "Calculator", steps: [] });
  assert.equal(rt.calls.length, 0);
  assert.match(res.content[0].text, /not run: the user spoke before this act started[\s\S]*7\*7 instead/);
});

test("a run that starts while the bridge reattaches waits for it instead of falling back", async () => {
  const runs = new RunManager(fakeRuntime());
  runs.channel.lastDetach = Date.now();
  assert.equal(runs.channel.delegates({}), true);
  const run = runs.start("open Notes");
  assert.ok(run instanceof DelegateRun);
  await tick();
  const sent = [];
  const req = { on() {} };
  const res = { writeHead() {}, write: (s) => { if (s.startsWith("data:")) sent.push(JSON.parse(s.slice(5))); } };
  runs.channel.attach(req, res, new URL("http://h/channel/attach?client=claude-code/x"));
  await tick();
  assert.deepEqual([sent[0]?.type, sent[0]?.run_id], ["task", run.id]);
});

test("a restarted service waits for a bridge that was live a moment ago", async () => {
  const rt = fakeRuntime();
  const first = new RunManager(rt);
  first.channel.attach({ on() {} }, { writeHead() {}, write() {} }, new URL("http://h/channel/attach"));
  const restarted = new RunManager(rt); // same logDir: channel-alive was just touched
  assert.equal(restarted.channel.attached(), null);
  assert.equal(restarted.channel.delegates({}), true);
  const plain = new RunManager(fakeRuntime());
  plain.reach.mark(plain.rt.cfg.provider, true); // a running local planner keeps its tasks
  assert.equal(plain.channel.delegates({}), false);
});

test("a delegated run fails soon when its agent disconnects for good", async () => {
  const runs = new RunManager(fakeRuntime());
  let close;
  runs.channel.attach({ on: (_, fn) => (close = fn) }, { writeHead() {}, write() {} }, new URL("http://h/channel/attach"));
  const run = runs.start("long task");
  await tick();
  const t0 = Date.now();
  close();
  await held(run.closed);
  assert.match(run.result.text, /connection to the AI was lost/);
  assert.ok(Date.now() - t0 < 6000);
});

test("jarvis claude is lean by default: no settings, skills, built-in tools or default prompt", () => {
  const a = claudeArgs("/x/mcp.json", []);
  const at = (f) => a[a.indexOf(f) + 1];
  assert.equal(at("--setting-sources"), "");
  assert.equal(at("--tools"), "");
  assert.ok(a.includes("--disable-slash-commands"));
  assert.match(at("--system-prompt"), /Jarvis command-bar decider/);
  assert.equal(JSON.parse(at("--settings")).skipDangerousModePermissionPrompt, undefined, "Claude Code's own warnings stay");
  assert.equal(a.filter((x) => x === "--system-prompt").length, 1);
  const own = claudeArgs("/x/mcp.json", ["--system-prompt", "mine"]);
  assert.deepEqual(own.filter((x) => x === "--system-prompt").length, 1);
  assert.equal(own.at(-1), "mine");
  const full = claudeArgs("/x/mcp.json", [], { full: true });
  assert.ok(!full.includes("--setting-sources") && !full.includes("--tools") && !full.includes("--system-prompt"));
  assert.equal(configuredFull({ OPENSKYDIVE_CLAUDE_FULL: "1" }), true);
  assert.equal(configuredFull({ OPENSKYDIVE_CLAUDE_FULL: "0" }), false);
});

test("jarvis claude passes the configured effort unless extra names one", () => {
  const e = (extra, effort) => { const a = claudeArgs("/x/mcp.json", extra, { model: "opus", effort }); return a.filter((x, i) => a[i - 1] === "--effort"); };
  assert.deepEqual(e([], "low"), ["low"]);
  assert.deepEqual(e(["--effort", "high"], "low"), ["high"]);
  assert.deepEqual(e(["--effort=max"], "low"), []);
  assert.deepEqual(e([], "default"), []);
  assert.deepEqual(e([], ""), []);
  assert.equal(configuredClaudeEffort({ OPENSKYDIVE_CLAUDE_EFFORT: "medium" }), "medium");
});

test("jarvis claude --args quotes each flag for a shell", async () => {
  const { shellQuote } = await import("../src/channel/launch.js");
  assert.equal(shellQuote("server:jarvis"), "server:jarvis");
  assert.equal(shellQuote("/a b/mcp.json"), "'/a b/mcp.json'");
  assert.equal(shellQuote("it's"), "'it'\\''s'");
});

test("jarvis claude forwards configured model to args and bridge mcp.json without duplicating --model", () => {
  assert.deepEqual(claudeArgs("/x/mcp.json", [], { model: "sonnet" }).slice(-2), ["--model", "sonnet"]);
  assert.deepEqual(claudeArgs("/x/mcp.json", ["--model", "haiku"], { model: "sonnet" }).filter((x) => x === "--model").length, 1);
  assert.equal(extractModel(["--model=sonnet"]), "sonnet");
  const dir = mkdtempSync(join(tmpdir(), "osd-claude-"));
  const cfg = JSON.parse(readFileSync(writeConfig(dir, { model: "sonnet" }), "utf8"));
  assert.equal(cfg.mcpServers["jarvis"].env.OPENSKYDIVE_CLAUDE_MODEL, "sonnet");
});

test("multiple attached bridges report their models and setDecider switches between bridges and local planner", () => {
  const rt = fakeRuntime();
  const runs = new RunManager(rt);
  const req = { on() {} };
  const res = { writeHead() {}, write() {} };
  runs.channel.attach(req, res, new URL("http://h/channel/attach?client=claude-code/2&model=opus"));
  runs.channel.attach(req, res, new URL("http://h/channel/attach?client=claude-code/2&model=sonnet"));
  assert.equal(runs.channel.label(), "claude-code/2 (sonnet)");
  assert.equal(runs.deciderInfo().bridges.length, 2);
  const firstId = runs.deciderInfo().bridges[0].id;
  runs.setDecider({ bridge_id: firstId });
  assert.equal(runs.channel.label(), "claude-code/2 (opus)");
  const info = runs.setDecider({ decider: "local", provider: "local", claude_model: "sonnet" });
  assert.equal(info.decider, "local");
  assert.equal(info.delegating, false);
  assert.equal(info.claude_model, "sonnet");
  assert.equal(modelStatus(rt, {}, runs.channel).agent.kind, "local");
});

test("plain words at the end of a turn are the reply; none at all sends the agent back to work", async () => {
  const runs = new RunManager(fakeRuntime());
  attach(runs);
  const run = runs.start("open Calculator");
  await tick();
  assert.match(await runs.channel.plainEnd(""), /still open/);
  assert.equal(run.result, undefined);
  assert.equal(await runs.channel.plainEnd("Calculator is open."), null);
  assert.equal(run.result.text, "Calculator is open.");
  assert.equal(await runs.channel.plainEnd("more"), null);
});

test("the closing words of the task before are no answer to the next one, which has not reached Claude yet", async () => {
  const runs = new RunManager(fakeRuntime());
  runs.channel.join({ client: "claude-code", bridge: "one", write: () => {} });
  const run = runs.start("show me the way in Maps");
  run.reached = false;
  assert.equal(await runs.channel.plainEnd("The page is saved in your Documents."), null); assert.equal(run.result, undefined);
  await tick(); await tick(); assert.equal(run.reached, true);
  await runs.channel.plainEnd("It takes 20 minutes."); assert.equal(run.result.text, "It takes 20 minutes.");
});

test("a task that comes while the session is being renewed waits for the next one", async () => {
  const rt = fakeRuntime(), got = [], view = new View(); let leave = () => {};
  rt.log = (m) => { if (/^channel thread .*-> one/.test(m)) { leave(); setTimeout(() => runs.channel.join({ client: "claude-code", bridge: "two", view: new View(), write: (x) => got.push(["two", x]) }), 150); } }; // it goes while the screen is being read
  const runs = new RunManager(rt);
  leave = runs.channel.join({ client: "claude-code", bridge: "one", view, write: (m) => got.push(["one", m]) });
  const run = runs.start("show me the way in Maps");
  const until = Date.now() + 3000; while (!got.length && !run.result && Date.now() < until) await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(run.result, undefined); assert.equal(got[0]?.[0], "two");
  run.stop();
});

test("a task goes on in a new session when the one that worked on it is lost, and is not given twice to one that comes back", async () => {
  const runs = new RunManager(fakeRuntime()), got = [];
  const leave = runs.channel.join({ client: "claude-code", bridge: "one", write: (m) => got.push(["one", m.text]) });
  const run = runs.start("make a heart"); await tick(); await tick();
  assert.equal(got.length, 1);
  leave(); const again = runs.channel.join({ client: "claude-code", bridge: "one", write: (m) => got.push(["one again", m.text]) }); await tick(); await tick();
  assert.equal(got.length, 1);
  again(); runs.channel.join({ client: "claude-code", bridge: "two", write: (m) => got.push(["two", m.text]) }); await tick(); await tick();
  assert.equal(got.length, 2); assert.equal(got[1][0], "two"); assert.match(got[1][1], /make a heart[\s\S]*You take over/);
  run.stop(); await held(run.closed);
});

test("words said before the task has left go with it, never ahead of it", async () => {
  const runs = new RunManager(fakeRuntime()), sent = attach(runs);
  let free; const after = new Promise((ok) => (free = ok));
  const run = runs.start("Open the Wikipedia page about tides", { after });
  run.steer("The user goes on: and tell me what a spring tide is", undefined, { soft: true });
  await new Promise((ok) => setTimeout(ok, 400));
  assert.equal(sent.length, 0, "nothing is sent before the task");
  free(); await tick(); await tick();
  assert.deepEqual(sent.map((m) => m.type), ["task"]);
  assert.match(sent[0].text, /page about tides[\s\S]*went on speaking[\s\S]*spring tide is/);
  await new Promise((ok) => setTimeout(ok, 400)); assert.equal(sent.length, 1, "and not a second time");
  run.steer("and a neap tide", undefined, { soft: true }); await new Promise((ok) => setTimeout(ok, 400));
  assert.equal(sent.at(-1).type, "steer"); run.stop();
});
