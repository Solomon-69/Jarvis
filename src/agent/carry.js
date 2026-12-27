// Threads for delegated runs (delegate.js): how a run decided by an attached MCP agent enters the
// thread log, and what the agent is told about the thread with each task.
//
// Log: the agent's channel tool calls become the same messages the built-in loop records
// (record.js): an assistant message with the call, then its result as text. An app's accessibility
// state is tagged kind "state" with a short head, so the projection can supersede it and the
// observer reads only the head. Images never enter the log.
//
// Task text: the agent keeps its own context, but it may not have this thread's: a restarted,
// compacted or other agent session, or a thread it has not seen. Then the task carries a memory
// block (observations first, then the current task, then a compact transcript of the unobserved
// runs), capped at about CAP_TOKENS. A thread the agent already has gets only the instruction,
// marked as continuing it. A fresh thread says plainly that earlier tasks are not part of it.
import { transcript } from "./observer.js";
import { meta, tokens } from "./projection.js";

const STATE_CHARS = 12000;
export const CAP_TOKENS = 2500;
const OBS_TOKENS = 1400;

let calls = 0;

// The text and, for an observe or act result, the AX state with its head.
export function splitResult(name, args, result) {
  const textOf = result.content?.find((c) => c.type === "text")?.text ?? "";
  const sc = result.structuredContent;
  if (result.isError) return { text: textOf };
  if (name === "observe") return { text: `ok: state of ${args.app} follows`, state: typeof sc?.text === "string" ? sc.text : textOf };
  if (name === "act") {
    try {
      const r = sc && typeof sc.ok === "boolean" ? sc : JSON.parse(textOf);
      const notes = (r.events ?? []).map((e) => e.note).filter(Boolean).join("; ");
      const head = r.ok ? `ok: ${notes} (${r.total_ms} ms)` : `failed: ${r.failed?.error ?? "the plan failed"}`;
      return { text: head, state: typeof r.state === "string" ? r.state : null };
    } catch { /* not JSON: keep the text */ }
  }
  return { text: textOf };
}

// One delegated tool call and its result, appended to the thread log.
export function logCall(thread, runId, name, args, result) {
  const id = `call_d${++calls}`;
  thread.push({ role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args ?? {}) } }] }, { kind: "calls", run: runId });
  const { text, state } = splitResult(name, args ?? {}, result);
  if (state) {
    thread.push({ role: "tool", tool_call_id: id, content: `${text}\n\nApp state now:\n${state.slice(0, STATE_CHARS)}` }, { kind: "state", app: args.app, head: text, run: runId });
  } else {
    thread.push({ role: "tool", tool_call_id: id, content: text }, { kind: "result", run: runId });
  }
}

// The last lines of `text` that fit in `budget` tokens.
function tail(text, budget) {
  if (tokens(text) <= budget) return text;
  const out = [];
  let used = tokens("(earlier lines omitted)\n");
  for (const line of text.split("\n").reverse()) {
    if (used + tokens(line) > budget) break;
    out.unshift(line);
    used += tokens(line) + 1;
  }
  return ["(earlier lines omitted)", ...out].join("\n");
}

const WORDS = new Set(["instruction", "steer"]), ONE = 700, ALL = 6000;

/** Everything the user said in this conversation, the first request and the newest above all. Left to the transcript, the first one was cut off when
 *  another session went on with the conversation: "Who's the talk for?" "You haven't told me" (it was said in the first sentence, 27 Dec 2026). */
export function userWords(log, end = log.length) {
  const said = log.slice(0, end).filter((m) => m.role === "user" && WORDS.has(meta(m).kind)).map((m) => String(meta(m).said ?? m.content)).map((t) => (t.length > ONE ? `${t.slice(0, ONE)}…` : t));
  let size = said.reduce((n, t) => n + t.length, 0), dropped = 0;
  while (size > ALL && said.length > 2) { size -= said.splice(1, 1)[0].length; dropped += 1; }
  return said.map((t, i) => `${i + 1 + (i ? dropped : 0)}. ${t}`);
}

// What this thread holds before log index `end`: observations, current task, unobserved transcript.
export function memoryBlock(thread, end = thread.log.length) {
  const parts = [];
  let left = CAP_TOKENS;
  if (thread.observations) {
    const obs = tail(thread.observations, OBS_TOKENS);
    parts.push(`<observations>\n${obs}\n</observations>`);
    left -= tokens(obs);
  }
  if (thread.currentTask) {
    parts.push(`<current-task>\n${thread.currentTask}\n</current-task>`);
    left -= tokens(thread.currentTask);
  }
  const said = userWords(thread.log, end);
  if (said.length > 1 || (said.length && parts.length)) parts.push(`<what-the-user-said>\n${said.join("\n")}\n</what-the-user-said>`);
  const recent = transcript(thread.log, thread.observedUntil, end);
  if (recent && left > 100) parts.push(`<recent-transcript>\n${tail(recent, left)}\n</recent-transcript>`);
  if (!parts.length) return "";
  return `<thread-memory thread="${thread.id}">\nEarlier in this command-bar conversation (you may not remember it; times are local):\n${parts.join("\n")}\n</thread-memory>`;
}

// The task message for the agent. `fresh`: the thread has no history. `known`: this agent was
// already given this thread's memory and the observations have not changed since.
export function taskText({ thread, instruction, fresh, known, end }) {
  if (fresh) return `New command-bar conversation (thread ${thread.id}). Earlier command-bar tasks are not part of this one: do not use their results.\n\n${instruction}`;
  const block = known ? "" : memoryBlock(thread, end);
  return `${block ? `${block}\nThe request below is the newest and decides what to do now. An older task goes on only when it asks for that.\n\n` : ""}Continuing command-bar conversation (thread ${thread.id}).\n\n${instruction}`;
}
