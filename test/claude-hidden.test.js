import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HiddenClaude, hiddenArgs, claudeBin, RENEW_TOKENS } from "../src/channel/claude-hidden.js";

// A stand-in for the claude command: `auth status` ends with `signed.code`, a session records what it is sent.
function fake({ code = 0 } = {}) {
  const signed = { code }, sessions = [];
  const run = (bin, args, opts) => {
    const c = new EventEmitter();
    if (args[0] === "auth") { setImmediate(() => c.emit("exit", signed.code)); return c; }
    Object.assign(c, { args, opts, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), sent: [], killed: false });
    c.stdin.on("data", (d) => c.sent.push(...String(d).trim().split("\n").map((l) => JSON.parse(l))));
    c.kill = () => { c.killed = true; setImmediate(() => c.emit("exit", null)); };
    sessions.push(c);
    return c;
  };
  return { signed, sessions, run };
}
function make(f, settings = { claudeHidden: true }) {
  const joined = [];
  const channel = { join: (b) => { joined.push(b); return () => joined.splice(joined.indexOf(b), 1); } };
  const h = new HiddenClaude({ channel, settings: () => settings, port: () => 1234, env: { CLAUDE_BIN: "/x/claude", CLAUDECODE: "1" }, run: f.run, dir: mkdtempSync(join(tmpdir(), "hc-")), retryMs: 5 });
  return { h, joined, settings };
}
const tick = (ms = 15) => new Promise((ok) => setTimeout(ok, ms));

test("off unless the user picked Claude; no session while signed out", async () => {
  const f = fake({ code: 1 }), { h, joined, settings } = make(f, {});
  assert.equal(await h.sync(), "off");
  settings.claudeHidden = true;
  assert.equal(await h.sync(), "signin");
  assert.equal(f.sessions.length + joined.length, 0);
  f.signed.code = 0;
  assert.equal(await h.sync(), "ready");
  assert.equal(joined.length, 1);
  settings.decider = "local";
  assert.equal(await h.sync(), "off");
  assert.ok(f.sessions[0].killed);
  assert.equal(joined.length, 0);
});

test("the session has this app's tools only and never skips a permission", () => {
  const a = hiddenArgs("/c.json", { model: "haiku", effort: "low" });
  assert.equal(a[a.indexOf("--tools") + 1], "");
  assert.ok(a.includes("--strict-mcp-config"));
  assert.ok(!a.some((x) => /dangerously|bypass/i.test(x)));
  assert.ok(a[a.indexOf("--allowedTools") + 1].split(",").every((t) => t.startsWith("mcp__")));
  assert.deepEqual(a.slice(-4), ["--model", "haiku", "--effort", "low"]);
});

test("a task is one user message, a correction says it is one", async () => {
  const f = fake(), { h, joined } = make(f);
  await h.sync();
  joined[0].write({ type: "task", run_id: "r1", text: "open Notes" });
  joined[0].write({ type: "steer", run_id: "r1", text: "no, Safari" });
  await tick();
  const [a, b] = f.sessions[0].sent;
  assert.equal(a.message.role, "user");
  assert.match(a.message.content, /run_id="r1" kind="task"[\s\S]*open Notes/);
  assert.match(b.message.content, /More from the user while you work on this: an addition or a correction\. Do it as well before you answer:\nno, Safari/);
  assert.equal(f.sessions[0].opts.env.CLAUDECODE, undefined);
  h.stop();
});

test("a new model or a long history starts a new session; a crash too, but not for ever", async () => {
  const f = fake(), { h, settings, joined } = make(f);
  await h.sync();
  settings.claudeModel = "sonnet";
  await h.sync();
  assert.equal(f.sessions.length, 2);
  joined[0].write({ type: "task", run_id: "r", text: "x" });
  f.sessions[1].stdout.write(`${JSON.stringify({ type: "result", num_turns: 1, usage: { input_tokens: RENEW_TOKENS + 1 } })}\n`);
  await tick();
  assert.equal(f.sessions.length, 3);
  for (let i = 2; i < 5; i++) { f.sessions[i]?.emit("exit", 1); await tick(25); }
  assert.equal(h.state, "error");
  assert.equal(f.sessions.length, 5);
  assert.equal(joined.length, 0);
});

test("a session that says it is signed out waits for the user", async () => {
  const f = fake(), { h } = make(f);
  await h.sync();
  f.sessions[0].stdout.write(`${JSON.stringify({ type: "result", is_error: true, result: "Not logged in · Please run /login" })}\n`);
  await tick(30);
  assert.equal(h.state, "signin");
  assert.equal(f.sessions.length, 1);
});

test("the claude command is looked for where its installers put it", () => {
  assert.equal(claudeBin({ HOME: "/h" }, (p) => p === "/opt/homebrew/bin/claude"), "/opt/homebrew/bin/claude");
  assert.equal(claudeBin({ HOME: "/h" }, () => false), null);
});

test("an answer that got lost is asked for again, but never while a tool works", async () => {
  const f = fake(), { h, joined } = make(f);
  h.silentMs = 30;
  await h.sync();
  const c = f.sessions[0], says = (e) => c.stdout.write(`${JSON.stringify(e)}\n`), again = () => c.sent.filter((m) => m.type === "control_request").length;
  joined[0].write({ type: "task", run_id: "r1", text: "open Notes" });
  says({ type: "assistant", message: { content: [{ type: "tool_use", id: "t", name: "act" }] } });
  await tick(70);
  assert.equal(again(), 0);
  says({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t" }] } });
  await tick(45);
  assert.equal(again(), 1);
  says({ type: "result", is_error: true, subtype: "error_during_execution" });
  await tick(10);
  assert.match(c.sent.at(-1).message.content, /was lost on the way/);
  assert.equal(h.open, 1);
  says({ type: "result", usage: {} });
  await tick(60);
  assert.equal(again(), 1);
  assert.equal(h.open, 0);
  h.stop();
});

test("a used-up plan: no session until it has room again, what comes next goes to the free model, and another model is tried at once", async () => {
  const f = fake(), { h, joined, settings } = make(f), told = [];
  h.channel.spent = (until) => told.push(until);
  await h.sync();
  const resetsAt = Math.round(Date.now() / 1000) + 7200, say = (info) => f.sessions[0].stdout.write(`${JSON.stringify({ type: "rate_limit_event", rate_limit_info: { resetsAt, unifiedWindows: { five_hour: { utilization: 0.97 }, seven_day: { utilization: 0.4 } }, ...info } })}\n`);
  say({ status: "allowed" });
  await tick();
  assert.deepEqual([h.state, h.plan.hours, h.plan.week], ["ready", 0.97, 0.4]);
  say({ status: "rejected" });
  await tick(30);
  assert.deepEqual([h.state, told, joined.length, h.channel.lastDetach], ["spent", [resetsAt * 1000], 0, 0]);
  await h.sync();
  assert.equal(f.sessions.length, 1);
  settings.claudeModel = "haiku";
  await h.sync();
  assert.deepEqual([h.state, f.sessions.length], ["ready", 2]);
  h.stop();
});

test("an act is read along while Claude writes it, only the first call of an answer, and an answer that is cut off says what was done", async () => {
  const f = fake(), read = []; let cuts = 0;
  const reader = () => { const r = { text: "", over: false, push(p) { this.text += p; }, end() { this.over = true; } }; read.push(r); return r; };
  const channel = { join: () => () => {}, reader, cutOff: async () => { cuts++; return "Already carried out from the lost answer: [1]"; } };
  const h = new HiddenClaude({ channel, settings: () => ({ claudeHidden: true }), port: () => 1, env: { CLAUDE_BIN: "/x/claude" }, run: f.run, dir: mkdtempSync(join(tmpdir(), "hc-")), retryMs: 5 });
  await h.sync();
  const [c] = f.sessions, ev = (event) => h.event(c, { type: "stream_event", event });
  assert.equal(c.opts.env.CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING, "1");
  ev({ type: "message_start" });
  ev({ type: "content_block_start", content_block: { type: "tool_use", name: "mcp__openskydive__act" } });
  if (!read.length) { const { SERVER } = await import("../src/channel/launch.js"); ev({ type: "message_start" }); ev({ type: "content_block_start", content_block: { type: "tool_use", name: `mcp__${SERVER}__act` } }); }
  ev({ type: "content_block_delta", delta: { type: "input_json_delta", partial_json: '{"steps":' } });
  ev({ type: "content_block_delta", delta: { type: "input_json_delta", partial_json: "[]}" } });
  assert.deepEqual([read.length, read[0].text, read[0].over], [1, '{"steps":[]}', false]);
  ev({ type: "content_block_stop" }); assert.equal(read[0].over, true);
  const { SERVER } = await import("../src/channel/launch.js"), act = { type: "content_block_start", content_block: { type: "tool_use", name: `mcp__${SERVER}__act` } };
  ev(act); assert.equal(read.length, 1); // a second call of the same answer waits for the first
  ev({ type: "message_start" }); assert.equal(cuts, 0); ev(act); assert.equal(read.length, 2);
  ev({ type: "message_start" }); assert.equal(cuts, 1); // the answer before it never ended
  h.open = 1; h.lost = true; h.event(c, { type: "result" }); await tick();
  assert.match(c.sent.at(-1).message.content, /lost on the way.*Already carried out from the lost answer: \[1\]/);
  h.stop();
});

test("words said during a task that join its turn leave no answer owed: the session is not asked again, nor killed", async () => {
  const f = fake(); let write;
  const channel = { join: (o) => { write = o.write; return () => {}; } };
  const h = new HiddenClaude({ channel, settings: () => ({ claudeHidden: true }), port: () => 1, env: { CLAUDE_BIN: "/x/claude" }, run: f.run, dir: mkdtempSync(join(tmpdir(), "hc-")), retryMs: 5 });
  h.silentMs = 20; await h.sync();
  const [c] = f.sessions, read = (m) => h.event(c, { type: "user", isReplay: true, uuid: m.uuid, message: { role: "user", content: m.message.content } });
  write({ type: "task", text: "one", run_id: "r" }); read(c.sent.at(-1));
  write({ type: "steer", text: "and two", run_id: "r" }); read(c.sent.at(-1));
  h.event(c, { type: "result", result: "" });
  assert.equal(h.open, 0);
  const n = c.sent.length; await new Promise((ok) => setTimeout(ok, 60)); assert.equal(c.sent.length, n); // not asked again
  write({ type: "task", text: "three", run_id: "s" }); write({ type: "steer", text: "four", run_id: "s" }); read(c.sent.at(-2));
  h.event(c, { type: "result", result: "" });
  assert.equal(h.open, 1); // "four" came too late for that turn: it gets one of its own
  h.stop();
});

test("while the last row of a lost answer comes to its end, Claude has nothing to answer: it is not asked again", async () => {
  const f = fake(), { h, joined, channel } = make(f); h.silentMs = 30;
  await h.sync();
  const c = f.sessions[0], says = (e) => c.stdout.write(`${JSON.stringify(e)}\n`), again = () => c.sent.filter((m) => m.type === "control_request").length;
  let let_go; h.channel.cutOff = () => new Promise((k) => (let_go = k));
  joined[0].write({ type: "task", run_id: "r1", text: "open Notes" }); await tick(45);
  assert.equal(again(), 1);
  says({ type: "result", is_error: true, subtype: "error_during_execution" }); await tick(90);
  assert.equal(again(), 1); assert.ok(h.alive(c));
  let_go("Already carried out: x"); await tick(5);
  assert.match(c.sent.at(-1).message.content, /was lost on the way.*Already carried out: x/s); h.stop();
});

test("Stop ends the thought as well, and an action of the task before never counts for the next", async () => {
  const f = fake(), { h, joined } = make(f);
  await h.sync();
  const c = f.sessions[0], b = joined[0], say = (o) => c.stdout.write(`${JSON.stringify(o)}\n`);
  b.write({ type: "task", run_id: "1", text: "write a long text" });
  await tick();
  say({ type: "user", isReplay: true, uuid: c.sent.at(-1).uuid });
  await tick();
  assert.equal(b.owesReading(), false);
  assert.equal(b.stopTurn(), true);
  await tick();
  assert.equal(c.sent.at(-1).request.subtype, "interrupt");
  b.write({ type: "task", run_id: "2", text: "hold a key" });
  await tick();
  assert.equal(b.owesReading(), true, "a call that comes now is the old one's");
  say({ type: "result", is_error: false, result: "", num_turns: 1, usage: {} });
  say({ type: "user", isReplay: true, uuid: c.sent.at(-1).uuid });
  await tick();
  assert.equal(b.owesReading(), false);
  say({ type: "result", is_error: false, result: "", num_turns: 1, usage: {} });
  await tick();
  assert.equal(b.stopTurn(), false, "nothing runs: nothing to end");
  h.stop();
});
