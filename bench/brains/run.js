#!/usr/bin/env node
// Judges a brain on the requests of tasks.js: the real prompt and tools of a local model (src/agent/local.js) on a pretend Mac
// (world.js), so nothing on this computer is touched. Prints per task: right or what was wrong, turns and seconds.
//   node bench/brains/run.js --url http://127.0.0.1:8080/v1 --model name [--only id,id] [--extra '{"json":1}'] [--json out.json]
import { writeFileSync } from "node:fs";
import { LOCAL_PROMPT, localTools } from "../../src/agent/local.js";
import { ChatBrain } from "../../src/agent/chat.js";
import { nowLine } from "../../src/agent/thread.js";
import { settled } from "../../src/agent/settled.js";
import { LookAhead } from "../../src/agent/lookahead.js";
import { TASKS } from "./tasks.js";
import { World } from "./world.js";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const NOW = new Date(2026, 11, 25, 10, 5);
const cfg = { name: "bench", baseUrl: arg("url", "http://127.0.0.1:8080/v1"), model: arg("model", "local"), agentMaxTokens: 1400, agentExtraBody: JSON.parse(arg("extra", "{}")) };
const only = arg("only", "").split(",").filter(Boolean);

async function one(task) {
  const world = new World(task.world), brain = new ChatBrain(cfg), t0 = Date.now();
  // What the app reads while the user is still speaking (lookahead.js); --plain 1 leaves it out.
  const ahead = arg("plain") ? null : await new LookAhead({ on: true, now: () => +NOW, run: async (tool, args) => ({ text: world.run(tool, args) }) }).take(task.say);
  world.calls.length = 0;
  const messages = [{ role: "system", content: LOCAL_PROMPT }, { role: "user", content: [nowLine(task.say, NOW), settled(task.say)].filter(Boolean).join("\n") }];
  if (ahead) messages.push({ role: "assistant", content: "", tool_calls: ahead.calls.map((c, i) => ({ id: `ahead_${i}`, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) },
    ...ahead.calls.map((c, i) => ({ role: "tool", tool_call_id: `ahead_${i}`, content: c.result }))); // as loop.js does
  let answer = "", turns = 0, first = null, out = 0;
  while (turns < 12) {
    const r = await brain.turn({ messages, tools: localTools(), signal: AbortSignal.timeout(180_000), onText() {}, onThought() {}, onToolCall() {}, onRetry() {} });
    turns++; out += r.usage?.output ?? 0;
    first ??= Date.now() - t0;
    if (!r.toolCalls?.length) { answer = r.text ?? ""; break; }
    messages.push({ role: "assistant", content: r.text ?? "", tool_calls: r.toolCalls });
    for (const c of r.toolCalls) {
      let text;
      try { text = world.run(c.function.name, JSON.parse(c.function.arguments || "{}")); } catch (e) { text = `error: ${e.message}`; }
      messages.push({ role: "tool", tool_call_id: c.id, content: text });
    }
  }
  const wrong = task.check(world, answer);
  return { id: task.id, ok: !wrong.length, wrong, turns, s: (Date.now() - t0) / 1000, first_s: first / 1000, out, answer, calls: world.calls };
}

const rows = [];
for (const t of TASKS.filter((x) => !only.length || only.includes(x.id))) {
  const r = await one(t).catch((e) => ({ id: t.id, ok: false, wrong: [e.message], turns: 0, s: 0, first_s: 0, out: 0 }));
  rows.push(r);
  console.log(`${r.ok ? "PASS" : "FAIL"} ${r.id.padEnd(17)} ${r.s.toFixed(1).padStart(5)} s  ${r.turns} turns  first ${r.first_s.toFixed(1)} s  ${r.out}tok ${(r.calls ?? []).map((c) => c[0]).join(",")}${r.ok ? "" : `  | missing: ${r.wrong.join("; ")} | ${String(r.answer ?? "").slice(0, 140).replace(/\s+/g, " ")}`}`);
}
const mid = [...rows].sort((a, b) => a.s - b.s)[rows.length >> 1];
console.log(`${rows.filter((r) => r.ok).length}/${rows.length} right, median ${mid?.s.toFixed(1)} s`);
if (arg("json")) writeFileSync(arg("json"), JSON.stringify(rows, null, 1));
