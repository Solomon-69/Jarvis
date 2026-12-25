// The user's own, unmodified Claude Code, kept running out of sight by the service so the first word of a task finds
// it ready (agent.claudeHidden: true; POST /agent/claude {on}). It is one `claude -p` session in stream-json mode:
//   service -> claude   each task or correction, as one user message on its stdin
//   claude -> service   its few, short tools (src/fast/tools.js), over MCP at /hand of this service (src/fast/server.js)
// It has no built-in tools and only this app's MCP tools are allowed, so it never has a permission to ask for. The
// person signs in themselves with Claude Code's own `claude auth login`. This file asks only whether they are signed in
// (the exit code of `claude auth status`); it never reads, copies or stores the sign-in, and Claude Code talks to
// Anthropic by itself.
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
  return ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence",
    "--mcp-config", configFile, "--strict-mcp-config", "--allowedTools", fastNames().map((t) => `mcp__${SERVER}__${t}`).join(","), ...slimArgs(["--system-prompt"]), "--system-prompt", FAST_PROMPT,
    ...(model ? ["--model", model] : []), ...(effort && effort !== "default" ? ["--effort", effort] : [])];
}

export const userLine = (msg) => `${JSON.stringify({ type: "user", message: { role: "user",
  content: channelTag(msg.type === "steer" ? { ...msg, text: `Correction for the task in progress:\n${msg.text}` } : msg) } })}\n`;

export class HiddenClaude extends HiddenAgent {
  static dir = sessionDir;
  id = "claude";
  name = "claude";
  client = "claude-code";
  statusArgs = ["auth", "status"];

  picked(s) { return s.claudeHidden === true; }
  key(s) { return `${s.claudeModel ?? ""}|${s.claudeEffort ?? ""}`; }
  model(s) { return claudeModelId(s.claudeModel); }
  shown(model) { return claudeName(model); }
  bin() { return claudeBin(this.env); }

  launch(bin, s) {
    mkdirSync(this.dir, { recursive: true });
    const config = join(this.dir, "hidden-mcp.json");
    writeFileSync(config, JSON.stringify({ mcpServers: { [SERVER]: { type: "http", url: `http://127.0.0.1:${this.port()}/hand`, headers: { Authorization: `Bearer ${HAND_KEY}` }, alwaysLoad: true } } }), { mode: 0o600 });
    return this.run(bin, hiddenArgs(config, { model: this.model(s), effort: s.claudeEffort ?? configuredClaudeEffort(this.env) }),
      { cwd: this.dir, env: this.childEnv(), stdio: ["pipe", "pipe", "pipe"] });
  }

  // Nothing beside the work itself: no titles for a session nobody sees, no updates while a task runs.
  childEnv() { return { ...super.childEnv(), CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1", MCP_TOOL_TIMEOUT: "600000" }; }
  newView() { return (this.view = new View()); }

  write(child, msg) { child.stdin.write(userLine(msg)); }

  event(child, e) {
    if (e.type === "system" && e.subtype === "init" && e.model && e.model !== this.answers) { this.answers = e.model; this.log(`claude: ${claudeName(e.model)} (${e.model}) answers`); }
    if (e.type === "assistant" && this.child === child) { // how much is read again at each step
      const u = e.message?.usage ?? {}, now = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
      if (this.view && now > RENEW_TOKENS) this.view.long = true;
    }
    if (e.type !== "result") return;
    this.open = Math.max(0, this.open - 1);
    const u = e.usage ?? {};
    this.used = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    this.log(`claude turn ${e.is_error ? "failed" : "done"} ${e.duration_ms ?? "?"}ms, ${e.num_turns ?? "?"} steps, ${this.used} tokens read`);
    if (e.is_error && /not logged in|\/login|authenticat/i.test(String(e.result ?? ""))) return this.signedOut(child);
    // The usage of a turn adds up its steps, so it is divided by them for the history's own length.
    if (this.child === child && !this.open && this.used / Math.max(1, e.num_turns ?? 1) > RENEW_TOKENS) this.renew();
  }
}
