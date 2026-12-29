// ChatGPT (Codex) and Gemini (Antigravity) kept out of sight, spoken to through stand-ins for their programs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HiddenCodex, choicesOf, codexArgs, codexBin, olderThreadParams, pickModel, threadParams, toolAnswer } from "../src/channel/codex-hidden.js";
import { HiddenGemini } from "../src/channel/gemini-hidden.js";
import { HiddenAgents } from "../src/channel/hidden.js";
import { saveAgentSettings } from "../src/agent/settings.js";
import { Stage } from "../src/agent/stage.js";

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
  if (m.method === "model/list") c.say({ id: m.id, result: { data: [{ model: "gpt-6.1-terra", displayName: "GPT-6.1 Terra", serviceTiers: [{ id: "priority" }] }] } });
  if (m.method === "thread/start") c.say({ id: m.id, result: { thread: { id: "t1" } } });
  if (m.method === "turn/start") c.say({ id: m.id, result: { turn: { id: "u1" } } });
};
function make(Kind, f, settings, env = { OPENSKYDIVE_CODEX_BIN: "/x/codex", OPENSKYDIVE_AGY_BIN: "/x/agy" }) {
  const joined = [];
  const channel = { call: async (name, args) => ({ content: [{ type: "text", text: `${name} ${JSON.stringify(args)}` }] }), join: (b) => { joined.push(b); return () => joined.splice(joined.indexOf(b), 1); } };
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
  assert.deepEqual(c.sent.map((m) => m.method), ["initialize", "initialized", "model/list", "thread/start", "turn/start", "turn/steer"]);
  assert.equal(c.sent[3].params.serviceTier, "priority");
  assert.match(c.sent[4].params.input[0].text, /open Notes/);
  assert.equal(c.sent[4].params.effort, "low");
  assert.equal(c.sent[5].params.expectedTurnId, "u1");
  assert.match(c.sent[5].params.input[0].text, /More from the user while you work on this: an addition or a correction\. Do it as well before you answer:\nno, Safari/);
  c.say({ method: "turn/completed", params: { turn: { status: "completed" } } });
  await tick();
  joined[0].write({ type: "task", run_id: "r2", text: "thanks" });
  await tick();
  assert.equal(c.sent.at(-1).method, "turn/start");
  h.stop();
  assert.ok(c.killed && !joined.length);
});

test("ChatGPT has this app's tools only and is refused anything else it asks", async () => {
  const a = codexArgs();
  for (const t of ["shell_tool", "unified_exec", "browser_use", "computer_use"]) assert.equal(a[a.indexOf(t) - 1], "--disable");
  const p = threadParams({ model: "m" });
  assert.equal(p.isolatedDynamicTools, true);
  assert.deepEqual(p.environments, []);
  assert.ok(p.dynamicTools.some((t) => t.name === "act") && p.dynamicTools.some((t) => t.name === "reply"));
  const o = olderThreadParams({ port: 1234, dir: "/d" });
  assert.equal(o.sandbox, "read-only");
  assert.equal(o.config.web_search, "disabled");
  assert.deepEqual(Object.keys(o.config.mcp_servers), ["jarvis"]);
  const f = fake({ answer: server }), { h } = make(HiddenCodex, f, { hiddenAgent: "codex" });
  await h.sync();
  f.sessions[0].say({ id: 9, method: "item/commandExecution/requestApproval", params: {} });
  await tick();
  assert.ok(f.sessions[0].sent.find((m) => m.id === 9).error);
  h.stop();
});

test("ChatGPT calls the app's tools on the same line, pictures included", async () => {
  const f = fake({ answer: server }), { h } = make(HiddenCodex, f, { hiddenAgent: "codex" });
  await h.sync();
  await tick();
  f.sessions[0].say({ id: 5, method: "item/tool/call", params: { tool: "observe", arguments: { app: "Notes" } } });
  await tick();
  assert.deepEqual(f.sessions[0].sent.find((m) => m.id === 5 && m.result).result, { success: true, contentItems: [{ type: "inputText", text: 'observe {"app":"Notes"}' }] });
  assert.deepEqual(toolAnswer({ content: [{ type: "image", mimeType: "image/jpeg", data: "QQ==" }], isError: true }), { success: false, contentItems: [{ type: "inputImage", imageUrl: "data:image/jpeg;base64,QQ==" }] });
  h.stop();
});

test("ChatGPT: words that come as a turn ends begin the next one, and none are lost", async () => {
  const f = fake({ answer: (c, m) => (m.method === "turn/steer" ? c.say({ id: m.id, error: { message: "no active turn to steer" } }) : server(c, m)) });
  const { h, joined } = make(HiddenCodex, f, { hiddenAgent: "codex" });
  await h.sync();
  joined[0].write({ type: "task", run_id: "r1", text: "open Notes" });
  joined[0].write({ type: "steer", run_id: "r1", text: "and Mail" });
  await tick(60);
  const turns = f.sessions[0].sent.filter((m) => m.method === "turn/start");
  assert.equal(turns.length, 2);
  assert.match(turns[1].params.input[0].text, /and Mail/);
  h.stop();
});

test("ChatGPT: Stop reaches a turn that has only just been asked for; the next words wait for its end", async () => {
  let turn = 0, begun;
  const f = fake({ answer: (c, m) => { if (m.method !== "turn/start") return server(c, m); const id = `u${++turn}`; if (turn > 1) return c.say({ id: m.id, result: { turn: { id } } }); begun = () => c.say({ id: m.id, result: { turn: { id } } }); } });
  const { h, joined } = make(HiddenCodex, f, { hiddenAgent: "codex" });
  await h.sync();
  joined[0].write({ type: "task", run_id: "r1", text: "open Notes" });
  await tick(20);
  assert.equal(joined[0].stopTurn(), true); assert.equal(joined[0].owesReading(), true, "a call that comes now is the old one's");
  joined[0].write({ type: "task", run_id: "r2", text: "open Mail" });
  begun(); await tick(40);
  const sent = (method) => f.sessions[0].sent.filter((m) => m.method === method);
  assert.equal(sent("turn/interrupt")[0]?.params.turnId, "u1"); assert.equal(sent("turn/start").length, 1); assert.equal(sent("turn/steer").length, 0, "not into the turn that ends");
  f.sessions[0].say({ method: "turn/completed", params: { turn: { id: "u1", status: "interrupted" } } });
  await tick(60);
  assert.match(sent("turn/start")[1].params.input[0].text, /open Mail/); assert.equal(joined[0].owesReading(), false);
  h.stop();
});

test("An older Codex gets the same tools over MCP; an answer without reply is the reply", async () => {
  const f = fake({ answer: (c, m) => (m.method === "thread/start" && m.params.dynamicTools ? c.say({ id: m.id, error: { message: "unknown field" } }) : server(c, m)) });
  const { h, joined } = make(HiddenCodex, f, { hiddenAgent: "codex" }), ended = [];
  h.channel.plainEnd = async (t) => { ended.push(t); return null; };
  await h.sync();
  joined[0].write({ type: "task", run_id: "r1", text: "hello" });
  await tick();
  const c = f.sessions[0];
  assert.ok(c.sent.filter((m) => m.method === "thread/start")[1].params.config.mcp_servers.jarvis.url.endsWith("/hand"));
  c.say({ method: "item/completed", params: { item: { type: "agentMessage", text: "Hello!" } } });
  c.say({ method: "turn/completed", params: { turn: { status: "completed" } } });
  await tick();
  assert.deepEqual(ended, ["Hello!"]);
  h.stop();
});

test("The model for ChatGPT: the user's choice, else the first of ours the account has; the quick level only where there is one", () => {
  const quick = [{ id: "priority" }], all = [{ model: "gpt-6.2-sol", serviceTiers: quick }, { model: "gpt-6.1-terra", serviceTiers: quick }, { model: "plain", serviceTiers: [] }];
  assert.equal(pickModel(all).model, "gpt-6.1-terra");
  assert.equal(pickModel(all).tier, "priority");
  assert.equal(pickModel(all, "gpt-6.2-sol").model, "gpt-6.2-sol");
  assert.equal(pickModel(all, "plain").tier, null);
  assert.deepEqual(pickModel([]), { model: "", name: "", tier: null });
  assert.equal(pickModel(all, "gone-from-the-account").model, "gpt-6.1-terra");
  assert.equal(pickModel([], "gpt-6.2-sol").model, "gpt-6.2-sol");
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
  const res = "/Applications/ChatGPT.app/Contents/Resources";
  for (const at of [`${res}/codex-cli/bin/codex`, `${res}/codex`, `${res}/codex-next/bin/codex`, "/h/Applications/Codex.app/Contents/Resources/codex"])
    assert.equal(codexBin({ HOME: "/h" }, (p) => p === at, (d) => (d === res ? ["codex-next", "codex.png"] : [])), at);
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


test("ChatGPT's model is chosen in the menu: kept, taken back, and shown with what the account offers", () => {
  const list = [{ model: "plain", displayName: "Plain" }, { model: "old", hidden: true }, { model: "gpt-6.2-sol", displayName: "Sol" }, { model: "gpt-6.1-terra", displayName: "Terra" }];
  assert.deepEqual(choicesOf(list), [{ id: "gpt-6.1-terra", name: "Terra" }, { id: "gpt-6.2-sol", name: "Sol" }, { id: "plain", name: "Plain" }]);
  const file = join(mkdtempSync(join(tmpdir(), "codex-model-")), "config.json"); writeFileSync(file, "{}");
  const rt = { cfg: { file, agent: {} } }, saved = () => JSON.parse(readFileSync(file, "utf8")).agent;
  saveAgentSettings(rt, { codexModel: "gpt-6.2-sol" }); assert.equal(saved().codexModel, "gpt-6.2-sol");
  assert.throws(() => saveAgentSettings(rt, { codexModel: "x; rm" }), /no name/);
  saveAgentSettings(rt, { codexModel: "" }); assert.equal(saved().codexModel, undefined);
});
