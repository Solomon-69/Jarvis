// ChatGPT (Codex) and Gemini (Antigravity) kept out of sight, spoken to through stand-ins for their programs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HiddenCodex, codexArgs, codexBin, threadParams } from "../src/channel/codex-hidden.js";
import { HiddenGemini } from "../src/channel/gemini-hidden.js";
import { HiddenAgents } from "../src/channel/hidden.js";
import { saveAgentSettings } from "../src/agent/settings.js";
import { travelMs, Stage } from "../src/agent/stage.js";

const tick = (ms = 15) => new Promise((ok) => setTimeout(ok, ms));

function fake({ code = 0, answer } = {}) {
  const state = { code }, sessions = [];
  const run = (bin, args, opts) => {
    const c = new EventEmitter();
    if (args[0] === "login") { setImmediate(() => c.emit("exit", state.code)); return c; }
    Object.assign(c, { args, opts, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), sent: [], killed: false });
    c.say = (o) => c.stdout.write(`${JSON.stringify(o)}\n`);
    c.stdin.on("data", (d) => { for (const l of String(d).trim().split("\n")) { const m = JSON.parse(l); c.sent.push(m); answer?.(c, m); } });
    c.kill = () => { c.killed = true; setImmediate(() => c.emit("exit", null)); };
    sessions.push(c);
    return c;
  };
  return { state, sessions, run };
}
// What the app server answers to each request it gets.
const server = (c, m) => {
  if (m.method === "initialize") c.say({ id: m.id, result: {} });
  if (m.method === "thread/start") c.say({ id: m.id, result: { thread: { id: "t1" } } });
  if (m.method === "turn/start") c.say({ id: m.id, result: { turn: { id: "u1" } } });
};
function make(Kind, f, settings, env = { OPENSKYDIVE_CODEX_BIN: "/x/codex", OPENSKYDIVE_AGY_BIN: "/x/agy" }) {
  const joined = [];
  const channel = { join: (b) => { joined.push(b); return () => joined.splice(joined.indexOf(b), 1); } };
  const h = new Kind({ channel, settings: () => settings, port: () => 1234, env, run: f.run, dir: mkdtempSync(join(tmpdir(), "hidden-")), retryMs: 5 });
  h.prepare = () => {};
  return { h, joined, settings };
}

test("ChatGPT: a task opens a turn, words during it steer it, and the next task is a turn again", async () => {
  const f = fake({ answer: server }), { h, joined } = make(HiddenCodex, f, { hiddenAgent: "codex" });
  assert.equal(await h.sync(), "ready");
  assert.equal(joined[0].client, "chatgpt");
  joined[0].write({ type: "task", run_id: "r1", text: "open Notes" }); // before the thread is open
  await tick();
  const c = f.sessions[0];
  joined[0].write({ type: "steer", run_id: "r1", text: "no, Safari" });
  await tick();
  assert.deepEqual(c.sent.map((m) => m.method), ["initialize", "initialized", "thread/start", "turn/start", "turn/steer"]);
  assert.match(c.sent[3].params.input[0].text, /open Notes/);
  assert.equal(c.sent[4].params.expectedTurnId, "u1");
  assert.match(c.sent[4].params.input[0].text, /Correction for the task in progress:\nno, Safari/);
  c.say({ method: "turn/completed", params: { turn: { status: "completed" } } });
  await tick();
  joined[0].write({ type: "task", run_id: "r2", text: "thanks" });
  await tick();
  assert.equal(c.sent.at(-1).method, "turn/start");
  h.stop();
  assert.ok(c.killed && !joined.length);
});

test("ChatGPT has this app's tools only, runs read-only and is refused anything else it asks", async () => {
  const a = codexArgs();
  for (const t of ["shell_tool", "unified_exec", "browser_use", "computer_use"]) assert.equal(a[a.indexOf(t) - 1], "--disable");
  const p = threadParams({ port: 1234, dir: "/d" });
  assert.equal(p.sandbox, "read-only");
  assert.equal(p.config.web_search, "disabled");
  assert.deepEqual(Object.keys(p.config.mcp_servers), ["jarvis"]);
  const f = fake({ answer: server }), { h } = make(HiddenCodex, f, { hiddenAgent: "codex" });
  await h.sync();
  f.sessions[0].say({ id: 9, method: "item/commandExecution/requestApproval", params: {} });
  await tick();
  assert.ok(f.sessions[0].sent.find((m) => m.id === 9).error);
  h.stop();
});

test("ChatGPT signed out: before it starts, and while it runs", async () => {
  const f = fake({ code: 1, answer: server }), { h, joined } = make(HiddenCodex, f, { hiddenAgent: "codex" });
  assert.equal(await h.sync(), "signin");
  assert.equal(f.sessions.length, 0);
  f.state.code = 0;
  assert.equal(await h.sync(), "ready");
  await tick();
  f.sessions[0].say({ method: "error", params: { error: { message: "unexpected status 401 Unauthorized" }, willRetry: false } });
  await tick(40);
  assert.equal(h.state, "signin");
  assert.equal(joined.length, 0);
  assert.equal(f.sessions.length, 1);
  assert.equal(make(HiddenCodex, f, {}, { HOME: "/nobody" }).h.state, "off");
  assert.equal(codexBin({ HOME: "/h" }, (p) => p === "/h/.local/bin/codex"), "/h/.local/bin/codex");
  assert.equal(codexBin({ HOME: "/h" }, () => false), null);
});

test("Gemini: one line per task; a session that never opened means signed out", async () => {
  const f = fake(), { h, joined } = make(HiddenGemini, f, { hiddenAgent: "gemini" });
  assert.equal(await h.sync(), "ready");
  assert.equal(joined[0].client, "gemini");
  const c = f.sessions[0];
  c.say({ event: "init", conversation_id: "c" });
  joined[0].write({ type: "task", run_id: "r1", text: "open Notes" });
  await tick();
  assert.match(c.sent[0].message.content, /open Notes/);
  c.emit("exit", 1);
  await tick(40);
  assert.equal(f.sessions.length, 2, "a session that had opened starts again");
  f.sessions[1].emit("exit", 1);
  await tick(40);
  assert.equal(h.state, "signin");
  assert.equal(f.sessions.length, 2);
  h.stop();
});

test("one agent at a time: picking one stops the other", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "hidden-cfg-")), "config.json");
  writeFileSync(file, JSON.stringify({ agent: { claudeHidden: true } }));
  const rt = { cfg: { file, agent: { claudeHidden: true } } }, saved = () => JSON.parse(readFileSync(file, "utf8")).agent;
  saveAgentSettings(rt, { claudeHidden: false, hiddenAgent: "codex" });
  assert.deepEqual([saved().claudeHidden, saved().hiddenAgent], [undefined, "codex"]);
  saveAgentSettings(rt, { hiddenAgent: "gemini" });
  assert.equal(saved().hiddenAgent, "gemini");
  saveAgentSettings(rt, { claudeHidden: true });
  assert.deepEqual([saved().claudeHidden, saved().hiddenAgent], [true, undefined]);
  assert.throws(() => saveAgentSettings(rt, { hiddenAgent: "other" }), /claude, codex, gemini/);
  const f = fake({ answer: server }), s = { hiddenAgent: "codex" }, codex = make(HiddenCodex, f, s), gemini = make(HiddenGemini, f, s);
  const all = new HiddenAgents([codex.h, gemini.h]);
  await all.sync();
  assert.deepEqual(all.states(), { codex: "ready", gemini: "off" });
  s.hiddenAgent = "gemini";
  await all.sync();
  assert.deepEqual(all.states(), { codex: "off", gemini: "ready" });
  assert.ok(f.sessions[0].killed);
  all.stop();
});

test("an action waits for the pointer the user watches, no longer than the pointer takes", async () => {
  assert.equal(travelMs(1), 0);
  assert.equal(travelMs(100), 192);
  assert.equal(travelMs(5000), 420);
  const waits = [], wait = async (ms) => { waits.push(ms); };
  const on = new Stage({}, { on: true, raise: async () => true }), off = new Stage({}, { on: false });
  await on.travel({ action: "click", point: [100, 100] }, wait);
  await on.travel({ action: "click", point: [100, 200] }, wait);
  await on.travel({ action: "click", point: [100, 200] }, wait);
  await on.travel({ action: "click" }, wait);
  await on.travel({ action: "type", point: [900, 900] }, wait);
  await off.travel({ action: "click", point: [5, 5] }, wait);
  assert.deepEqual(waits, [384, 192]);
});
