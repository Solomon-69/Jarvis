// The user's own, unmodified Claude Code, kept running out of sight by the service so the first word of a task finds
// it ready (agent.claudeHidden: true; POST /agent/claude {on}). It is one `claude -p` session in stream-json mode:
//   service -> claude   each task or correction, as one user message on its stdin
//   claude -> service   its few, short tools (src/fast/tools.js), over MCP at /hand of this service (src/fast/server.js)
// It has no built-in tools and only this app's MCP tools are allowed, so it never has a permission to ask for. The
// person signs in themselves with Claude Code's own `claude auth login`. This file asks only whether they are signed in
// (the exit code of `claude auth status`); it never reads, copies or stores the sign-in, and Claude Code talks to
// Anthropic by itself.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { channelTag } from "../agent/standby.js";
import { HiddenAgent, findBin } from "./hidden.js";
import { SERVER, configuredClaudeEffort, sessionDir, slimArgs } from "./launch.js";
import { claudeModelId, claudeName } from "../agent/reasoning.js";
import { fastNames } from "../fast/tools.js";
import { HAND_KEY } from "../fast/server.js";
import { FAST_PROMPT } from "../fast/words.js";
import { View } from "../fast/view.js";

export const RENEW_TOKENS = 30000; // a longer history only makes each step slower: start afresh between tasks

export function claudeBin(env = process.env, exists = existsSync) {
  if (env.CLAUDE_BIN) return env.CLAUDE_BIN;
  return findBin("claude", env, exists, [join(env.HOME || homedir(), ".claude/local/claude")]);
}

export function hiddenArgs(configFile, { model = "", effort = "high" } = {}) {
  return ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--replay-user-messages", "--no-session-persistence",
    "--mcp-config", configFile, "--strict-mcp-config", "--allowedTools", fastNames().map((t) => `mcp__${SERVER}__${t}`).join(","), ...slimArgs(["--system-prompt"]), "--system-prompt", FAST_PROMPT,
    ...(model ? ["--model", model] : []), ...(effort && effort !== "default" ? ["--effort", effort] : [])];
}

// Claude Code says something at least every 2 s, also while it thinks (measured 2026-12-25: 1.7 s in 20 s of thinking). Longer silence
// with no tool at work is an answer that got lost on the way; without this it is waited for for minutes.
const SLOW_MS = 1500;
const QUIET_MS = 2500; // written down, to find out what the waiting is made of
export const SILENT_MS = 8000, STARTING_MS = 25000, MAX_ASKED_AGAIN = 3;
const ACT = `mcp__${SERVER}__act`;
const GO_ON = "Your last answer was lost on the way. Go on with the task from where it stands now. What is done stays done: look before doing anything again that may already have happened.";

export const userLine = (msg, uuid) => `${JSON.stringify({ type: "user", ...(uuid && { uuid }), message: { role: "user",
  content: channelTag(msg.type === "steer" ? { ...msg, text: `More from the user while you work on this: an addition or a correction. Do it as well before you answer:\n${msg.text}` } : msg) } })}\n`;

export class HiddenClaude extends HiddenAgent {
  static dir = sessionDir;
  id = "claude";
  name = "claude";
  client = "claude-code";
  statusArgs = ["auth", "status"];

  picked(s) { return s.claudeHidden === true; }
  key(s) { return `${s.claudeModel ?? ""}|${s.claudeEffort ?? ""}|${s.claudeStream !== false}`; }
  model(s) { return claudeModelId(s.claudeModel); }
  shown(model) { return claudeName(model); }
  bin() { return claudeBin(this.env); }

  launch(bin, s) {
    this.uses = this.model(s);
    mkdirSync(this.dir, { recursive: true });
    const config = join(this.dir, "hidden-mcp.json");
    writeFileSync(config, JSON.stringify({ mcpServers: { [SERVER]: { type: "http", url: `http://127.0.0.1:${this.port()}/hand`, headers: { Authorization: `Bearer ${HAND_KEY}` }, alwaysLoad: true } } }), { mode: 0o600 });
    this.unread = new Set();
    return this.run(bin, hiddenArgs(config, { model: this.model(s), effort: s.claudeEffort ?? configuredClaudeEffort(this.env) }),
      { cwd: this.dir, env: this.childEnv(), stdio: ["pipe", "pipe", "pipe"] });
  }

  // Nothing beside the work itself: no titles for a session nobody sees, no updates while a task runs.
  childEnv() { return { ...super.childEnv(), CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", ...(this.streams() && { CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING: "1" }), DISABLE_AUTOUPDATER: "1", MCP_TOOL_TIMEOUT: "600000" }; }
  // Haiku does not take a request that arrives inside a tool result for the user's own, and is right to be careful: with it every
  // task is a message of its own, sent once the turn before has ended (agent/channel.js).
  newView(model) { this.view = new View(); this.view.turns = /haiku/i.test(model ?? ""); return this.view; }

  write(child, msg) {
    if (this.open <= 1) { this.tools = 0; this.asked = 0; this.lost = false; this.heardAt = Date.now(); }
    const id = this.sent();
    if (msg?.type === "task") this.taskWords = id;
    child.stdin.write(userLine(msg, id));
    this.heard(child);
  }

  /** The user pressed Stop: the thought that runs ends as well. It once went on, and its action came when the next request was already open:
   *  told to hold a key, Jarvis typed the text of the task before (29 Dec 2026). */
  stopTurn(child) {
    if (this.child !== child || !this.open || this.held === child) return false;
    this.reader = null; this.tools = 0; this.cut = (this.cut ?? 0) + 1;
    child.stdin.write(`${JSON.stringify({ type: "control_request", request_id: `stop-${this.cut}`, request: { subtype: "interrupt" } })}\n`);
    return true;
  }

  /** The words of the task now open have not been read yet: a call that comes now belongs to the one before. */
  owesReading() { return !!this.taskWords && !!this.unread?.has(this.taskWords); }

  /** Words sent and not yet read by Claude, which confirms each one by its id. Words said during a task join the turn that runs: counting ends of turns
   *  alone left one "still owed" after them, and the session was asked again after 8 s and killed after 16, in the middle of the next task. */
  sent() { const id = randomUUID(); (this.unread ??= new Set()).add(id); return id; }

  /** It may end its turn with the answer in plain words and no `reply`: the task must not wait for more (it did, for 2 minutes). */
  async plainEnd(child, text) {
    const back = await this.channel.plainEnd?.(text);
    if (!back || this.child !== child || this.open) return;
    this.open++; this.tools = 0;
    child.stdin.write(`${JSON.stringify({ type: "user", uuid: this.sent(), message: { role: "user", content: back } })}\n`);
    this.heard(child);
  }

  /** Steps are carried out while Claude writes them; `agent.claudeStream: false` goes back to waiting for the whole call. */
  streams() { return this.settings().claudeStream !== false; }

  /** How long an answer was thought over and how long it took to write: a wait of 12 s before a table can be either, and each is shortened in another way. */
  timed(e, now = Date.now()) {
    const t = (this.pen ??= {});
    this.netAt = now;
    if (e?.type === "message_start") Object.assign(t, { from: now, name: null, chars: 0 });
    else if (e?.type === "content_block_start") Object.assign(t, { at: now, name: e.content_block?.name ?? e.content_block?.type, chars: 0 });
    else if (e?.type === "content_block_delta") t.chars += (e.delta?.partial_json ?? e.delta?.text ?? e.delta?.thinking ?? "").length;
    else if (e?.type === "content_block_stop" && t.name && now - t.at > SLOW_MS) this.log(`claude: ${t.name} ${((now - t.at) / 1000).toFixed(1)} s, ${t.chars} characters, begun ${((t.at - t.from) / 1000).toFixed(1)} s after the answer`);
  }

  /** What Claude is writing at this moment. */
  writes(e) {
    this.timed(e);
    if (e?.type === "message_start") { this.blocks = 0; if (this.reader) { this.reader = null; this.channel.cutOff?.(); } } // the answer before this one never ended
    if (e?.type === "content_block_start" && e.content_block?.type === "tool_use") this.reader = !this.blocks++ && !this.tools && e.content_block.name === ACT && this.streams() ? this.channel.reader?.() ?? null : null;
    if (!this.reader) return;
    try {
      if (e.delta?.type === "input_json_delta") this.reader.push(e.delta.partial_json);
      if (e.type === "content_block_stop") { this.reader.end(); this.reader = null; }
    } catch (x) { this.reader = null; this.log(`claude: a call that cannot be read along (${x.message})`); this.channel.cutOff?.(); }
  }

  /** A sign of life: the wait for the next one starts, unless a tool is at work or the turn is over. */
  heard(child, stopping = false) {
    clearTimeout(this.silence);
    if (!stopping) {
      const now = Date.now(), quiet = now - (this.heardAt ?? now);
      if (this.open && !this.tools && quiet > QUIET_MS) this.log(`claude: ${quiet} ms without a sign of life`);
      this.heardAt = now;
    }
    if (this.child !== child || !this.open || this.tools > 0 || this.held === child) return; // held: Claude has nothing to answer yet
    this.silence = setTimeout(() => this.askAgain(child), this.silentMs ?? (this.spoke === child ? SILENT_MS : STARTING_MS));
    this.silence.unref?.();
  }

  askAgain(child) {
    if (this.child !== child || !this.open) return;
    if (this.lost || (this.asked ?? 0) >= MAX_ASKED_AGAIN) { this.log("claude: does not even stop, starting it again"); return void child.kill(); } // the task goes on in the next one (agent/resume.js)
    this.lost = true; this.asked = (this.asked ?? 0) + 1;
    this.log("claude: silent too long, asking again");
    child.stdin.write(`${JSON.stringify({ type: "control_request", request_id: `again-${this.asked}`, request: { subtype: "interrupt" } })}\n`);
    this.heard(child, true);
  }

  /** It owes an answer and is at it. */
  alive(child) { return this.child === child && this.open > 0 && (this.tools > 0 || this.held === child || Date.now() - (this.heardAt ?? 0) < 2 * SILENT_MS); }

  stop() { clearTimeout(this.silence); super.stop(); }

  event(child, e) {
    if (e.type === "user" && e.isReplay && this.child === child) { this.reads = child; this.unread?.delete(e.uuid); return this.heard(child); }
    if (e.type === "assistant") this.tools = (this.tools ?? 0) + (e.message?.content ?? []).filter?.((c) => c.type === "tool_use").length;
    if (e.type === "user") { this.asked = 0; this.tools = Math.max(0, (this.tools ?? 0) - ([e.message?.content ?? []].flat().filter((c) => c?.type === "tool_result").length)); } // a step was done: silences before it do not count any more
    if (e.type === "result" && this.lost && this.child === child) { // the lost answer has ended; the task goes on
      this.lost = false; this.tools = 0;
      this.reader = null;
      this.held = child;
      Promise.resolve(this.channel.cutOff?.(true)).catch(() => "").then((done) => { this.held = null; if (this.child !== child) return; child.stdin.write(`${JSON.stringify({ type: "user", message: { role: "user", content: done ? `${GO_ON} ${done}` : GO_ON } })}\n`); this.heard(child); });
      return clearTimeout(this.silence);
    }
    if (e.type === "rate_limit_event") {
      const i = e.rate_limit_info ?? {}, w = i.unifiedWindows ?? {};
      this.plan = { hours: w.five_hour?.utilization ?? null, week: w.seven_day?.utilization ?? null, resetsAt: i.resetsAt ? i.resetsAt * 1000 : null };
      if (i.status === "rejected" && !i.isUsingOverage) return this.spent(child, this.plan.resetsAt ?? undefined);
    }
    this.spoke = child;
    this.heard(child, this.lost);
    if (e.type === "stream_event") return this.child === child && !e.parent_tool_use_id ? this.writes(e.event) : undefined;
    if (e.type === "system" && e.subtype === "init" && e.model && e.model !== this.answers) { this.answers = e.model; this.log(`claude: ${claudeName(e.model)} (${e.model}) answers`); }
    if (e.type === "assistant" && this.child === child) { // how much is read again at each step
      const u = e.message?.usage ?? {}, now = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
      if (this.view && now > RENEW_TOKENS) this.view.long = true;
    }
    if (e.type !== "result") return;
    this.open = this.reads === child ? this.unread.size : Math.max(0, this.open - 1);
    if (!this.open) clearTimeout(this.silence);
    const u = e.usage ?? {};
    this.used = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    this.log(`claude turn ${e.is_error ? "failed" : "done"} ${e.duration_ms ?? "?"}ms, ${e.num_turns ?? "?"} steps, ${this.used} tokens read (${u.cache_read_input_tokens ?? 0} kept, ${u.cache_creation_input_tokens ?? 0} new, ${u.output_tokens ?? 0} written), $${Number(e.total_cost_usd ?? 0).toFixed(4)} so far${this.plan ? `, plan ${Math.round((this.plan.hours ?? 0) * 100)} % of 5 h, ${Math.round((this.plan.week ?? 0) * 100)} % of the week` : ""}`);
    if (e.is_error && /(?:hit|reached) your .{0,30}limit|usage limit/i.test(String(e.result ?? ""))) return this.spent(child, this.plan?.resetsAt ?? undefined);
    if (e.is_error && /not logged in|\/login|authenticat/i.test(String(e.result ?? ""))) return this.signedOut(child);
    const wasCut = this.cut > 0;
    this.cut = 0;
    if (this.child === child && !this.open && !e.is_error && !wasCut) this.plainEnd(child, String(e.result ?? "").trim()).then(() => this.afresh(child, e), () => {});
    else this.afresh(child, e);
  }

  afresh(child, e) {
    if (this.child === child && !this.open && this.model(this.settings()) !== this.uses) return this.renew(); // the plan runs low, or has room again
    // The usage of a turn adds up its steps, so it is divided by them for the history's own length.
    if (this.child === child && !this.open && this.used / Math.max(1, e.num_turns ?? 1) > RENEW_TOKENS) this.renew();
  }
}
