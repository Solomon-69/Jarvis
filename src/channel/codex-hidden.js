// ChatGPT as the brain: the user's own, unmodified Codex CLI, signed in to their ChatGPT plan with Codex's own `codex login`, kept
// running out of sight (agent.hiddenAgent "codex"; hidden.js). It is one `codex app-server` process, spoken to in JSON-RPC lines:
//   service -> codex    initialize, thread/start with this app's instructions, then turn/start for a task and turn/steer for a correction
//   codex -> service    observe, act, open_app and reply through the `jarvis` MCP server (`jarvis channel --tools-only`)
// Its own tools (shell, files, browser, web search) are switched off for this thread and it runs read-only, so it can only
// use what the app gives it. Whether someone is signed in is asked with the exit code of `codex login status`.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { platform } from "../platform/index.js";
import { channelTag } from "../agent/standby.js";
import { BIN, HiddenAgent, findBin } from "./hidden.js";
import { RENEW_TOKENS } from "./claude-hidden.js";
import { instructions, systemPrompt } from "./instructions.js";
import { SERVER } from "./launch.js";

export const codexBin = (env = process.env, exists) => env.OPENSKYDIVE_CODEX_BIN || findBin("codex", env, exists, ["/Applications/ChatGPT.app/Contents/Resources/codex", "/Applications/Codex.app/Contents/Resources/codex"]);

// Everything of Codex's own that could act on the Mac or the web by itself.
const OFF = ["shell_tool", "unified_exec", "browser_use", "browser_use_external", "in_app_browser", "computer_use", "image_generation", "multi_agent", "apps", "plugins", "hooks", "goals"];

export const codexArgs = () => ["app-server", ...OFF.flatMap((f) => ["--disable", f])];

export function threadParams({ port, model = "", dir, node = process.execPath }) {
  return {
    cwd: dir, approvalPolicy: "never", sandbox: "read-only", ephemeral: true, ...(model && { model }),
    baseInstructions: systemPrompt(), developerInstructions: instructions(),
    config: {
      web_search: "disabled", project_doc_max_bytes: 0,
      mcp_servers: { [SERVER]: { command: node, args: [BIN, "channel", "--tools-only"], env: { OPENSKYDIVE_PORT: String(port) }, default_tools_approval_mode: "approve", tool_timeout_sec: 300, startup_timeout_sec: 20 } },
    },
  };
}

export const turnText = (msg) => channelTag(msg.type === "steer" ? { ...msg, text: `More from the user while you work on this: an addition or a correction. Do it as well before you answer:\n${msg.text}` } : msg);

export class HiddenCodex extends HiddenAgent {
  static dir = () => join(process.env.OPENSKYDIVE_LOG_DIR ?? platform.stateDir(), "chatgpt");
  id = "codex";
  name = "codex";
  client = "chatgpt";
  statusArgs = ["login", "status"];

  key(s) { return `${s.codexModel ?? ""}|${s.codexEffort ?? ""}`; }
  model(s) { return s.codexModel; }
  bin() { return codexBin(this.env); }

  launch(bin) {
    mkdirSync(this.dir, { recursive: true });
    return this.run(bin, codexArgs(), { cwd: this.dir, env: this.childEnv(), stdio: ["pipe", "pipe", "pipe"] });
  }

  send(child, method, params, then) {
    const id = then ? (this.ids = (this.ids ?? 0) + 1) : undefined;
    if (then) this.asked.set(id, then);
    child.stdin.write(`${JSON.stringify({ ...(id !== undefined && { id }), method, ...(params && { params }) })}\n`);
  }

  // The thread opens at once, so the first task finds it ready; a task that comes sooner waits for it.
  greet(child, s) {
    Object.assign(this, { asked: new Map(), thread: null, active: null, early: [], last: 0 });
    this.effort = s.codexEffort && s.codexEffort !== "default" ? s.codexEffort : s.codexEffort ? null : "low";
    this.send(child, "initialize", { clientInfo: { name: "jarvis", title: "Jarvis", version: "1" } }, () => {
      this.send(child, "initialized");
      this.send(child, "thread/start", threadParams({ port: this.port(), model: s.codexModel, dir: this.dir }), (r) => {
        this.thread = r.thread.id;
        for (const m of this.early.splice(0)) this.write(child, m);
      });
    });
  }

  write(child, msg) {
    if (!this.thread) { this.early.push(msg); return; }
    const input = [{ type: "text", text: turnText(msg), text_elements: [] }];
    if (this.active) { this.open = Math.max(0, this.open - 1); this.send(child, "turn/steer", { threadId: this.thread, expectedTurnId: this.active, input }, () => {}); return; }
    this.send(child, "turn/start", { threadId: this.thread, input, ...(this.effort && { effort: this.effort }) }, (r) => { this.active ??= r.turn?.id ?? null; });
  }

  event(child, e) {
    if (e.id !== undefined && !e.method) {
      const then = this.asked.get(e.id);
      this.asked.delete(e.id);
      if (e.error) { this.log(`codex: ${String(e.error.message).slice(0, 300)}`); if (!this.thread) child.kill(); return; }
      then?.(e.result ?? {});
      return;
    }
    // It has nothing to ask the person: whatever it requests besides the app's tools is declined.
    if (e.id !== undefined) { child.stdin.write(`${JSON.stringify({ id: e.id, error: { code: -32601, message: "not available" } })}\n`); return; }
    const p = e.params ?? {};
    if (e.method === "thread/tokenUsage/updated") this.last = p.tokenUsage?.last?.inputTokens ?? this.last;
    if (e.method === "account/rateLimits/updated") this.plan = { hours: (p.rateLimits?.primary?.usedPercent ?? 0) / 100, week: (p.rateLimits?.secondary?.usedPercent ?? 0) / 100, resetsAt: p.rateLimits?.primary?.resetsAt ? p.rateLimits.primary.resetsAt * 1000 : null };
    if (e.method === "error") this.failed(child, p.error, p.willRetry);
    if (e.method !== "turn/completed") return;
    this.active = null;
    this.open = Math.max(0, this.open - 1);
    this.log(`codex turn ${p.turn?.status ?? "done"} ${p.turn?.durationMs ?? "?"}ms, ${this.last} tokens read`);
    if (p.turn?.error) this.failed(child, p.turn.error);
    if (this.child === child && this.state === "ready" && !this.open && this.last > RENEW_TOKENS) this.renew();
  }

  failed(child, error, retrying = false) {
    const why = String(error?.message ?? "");
    this.log(`codex: ${why.slice(0, 300)}`);
    if (!retrying && (error?.codexErrorInfo === "usageLimitExceeded" || /usage limit/i.test(why))) return this.spent(child, this.plan?.resetsAt ?? undefined);
    if (!retrying && (error?.codexErrorInfo === "unauthorized" || /\b401\b|unauthorized|log ?in again/i.test(why))) this.signedOut(child);
  }
}
