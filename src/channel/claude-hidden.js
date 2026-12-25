// The user's own, unmodified Claude Code, kept running out of sight by the service so the first word of a task finds
// it ready (agent.claudeHidden: true; POST /agent/claude {on}). It is one `claude -p` session in stream-json mode:
//   service -> claude   each task or correction, as one user message on its stdin
//   claude -> service   observe, act, open_app and reply through the `jarvis` MCP server (`jarvis channel --tools-only`)
// It has no built-in tools and only this app's MCP tools are allowed, so it never has a permission to ask for. The
// person signs in themselves with Claude Code's own `claude auth login`. This file asks only whether they are signed in
// (the exit code of `claude auth status`); it never reads, copies or stores the sign-in, and Claude Code talks to
// Anthropic by itself.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { channelTag } from "../agent/standby.js";
import { BIN, HiddenAgent, findBin } from "./hidden.js";
import { ALLOWED, HIDDEN, SERVER, configuredClaudeEffort, sessionDir, slimArgs } from "./launch.js";

export const RENEW_TOKENS = 60000; // a longer history only makes each step slower: start afresh between tasks

export function claudeBin(env = process.env, exists = existsSync) {
  if (env.CLAUDE_BIN) return env.CLAUDE_BIN;
  return findBin("claude", env, exists, [join(env.HOME || homedir(), ".claude/local/claude")]);
}

export function hiddenArgs(configFile, { model = "", effort = "low" } = {}) {
  return ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence",
    "--mcp-config", configFile, "--strict-mcp-config", "--allowedTools", ALLOWED.join(","), "--disallowedTools", HIDDEN.join(","), ...slimArgs(),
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
  // Unless the user picked one: the quickest that was right on every spoken job (docs/voice-early.md), by its family name so it stays current.
  model(s) { return s.claudeModel || "sonnet"; }
  bin() { return claudeBin(this.env); }

  launch(bin, s) {
    mkdirSync(this.dir, { recursive: true });
    const config = join(this.dir, "hidden-mcp.json");
    writeFileSync(config, JSON.stringify({ mcpServers: { [SERVER]: { command: process.execPath, args: [BIN, "channel", "--tools-only"], env: { OPENSKYDIVE_PORT: String(this.port()) } } } }, null, 1));
    return this.run(bin, hiddenArgs(config, { model: this.model(s), effort: s.claudeEffort ?? configuredClaudeEffort(this.env) }),
      { cwd: this.dir, env: this.childEnv(), stdio: ["pipe", "pipe", "pipe"] });
  }

  write(child, msg) { child.stdin.write(userLine(msg)); }

  event(child, e) {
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
