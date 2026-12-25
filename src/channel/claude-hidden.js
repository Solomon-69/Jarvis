// The user's own, unmodified Claude Code, kept running out of sight by the service so the first word of a task finds
// it ready (agent.claudeHidden: true; POST /agent/claude {on}). It is one `claude -p` session in stream-json mode:
//   service -> claude   each task or correction, as one user message on its stdin
//   claude -> service   observe, act, open_app and reply through the `cielito` MCP server (`cielito channel --tools-only`)
// It has no built-in tools and only this app's MCP tools are allowed, so it never has a permission to ask for. The
// person signs in themselves with Claude Code's own `claude auth login`. This file asks only whether they are signed in
// (the exit code of `claude auth status`); it never reads, copies or stores the sign-in, and Claude Code talks to
// Anthropic by itself.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { channelTag } from "../agent/standby.js";
import { ALLOWED, SERVER, configuredClaudeEffort, sessionDir, slimArgs } from "./launch.js";

const BIN = fileURLToPath(new URL("../../bin/openskydive.js", import.meta.url));
const QUICK_EXIT_MS = 10000; // a session that ends sooner than this never worked
const MAX_QUICK_EXITS = 3;
export const RENEW_TOKENS = 60000; // a longer history only makes each step slower: start afresh between tasks

export function claudeBin(env = process.env, exists = existsSync) {
  if (env.CLAUDE_BIN) return env.CLAUDE_BIN;
  const home = env.HOME || homedir();
  return [join(home, ".local/bin/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude", join(home, ".claude/local/claude")].find((p) => exists(p)) ?? null;
}

export function hiddenArgs(configFile, { model = "", effort = "low" } = {}) {
  return ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence",
    "--mcp-config", configFile, "--strict-mcp-config", "--allowedTools", ALLOWED.join(","), ...slimArgs(),
    ...(model ? ["--model", model] : []), ...(effort && effort !== "default" ? ["--effort", effort] : [])];
}

export const userLine = (msg) => `${JSON.stringify({ type: "user", message: { role: "user",
  content: channelTag(msg.type === "steer" ? { ...msg, text: `Correction for the task in progress:\n${msg.text}` } : msg) } })}\n`;

export class HiddenClaude {
  // settings: () => the agent settings now; port: () => the service's port.
  constructor({ channel, settings, port, log = () => {}, env = process.env, run = spawn, dir = sessionDir(), retryMs = 2000 }) {
    Object.assign(this, { channel, settings, port, log, env, run, dir, retryMs });
    this.state = "off"; // off | missing | signin | ready | error
    this.child = null;
    this.quick = 0;
    this.used = 0;
    this.open = 0; // tasks sent whose turn has not ended
  }

  wanted() { const s = this.settings(); return s.claudeHidden === true && s.decider !== "local"; }
  key() { const s = this.settings(); return `${s.claudeModel ?? ""}|${s.claudeEffort ?? ""}`; }

  // Brings the session in line with the settings: started, stopped, or started again with another model or effort.
  async sync() {
    if (!this.wanted()) { this.stop(); this.state = "off"; return this.state; }
    if (this.child && this.running === this.key()) return this.state;
    this.stop();
    this.quick = 0;
    return this.start();
  }

  signedIn(bin) {
    return new Promise((ok) => {
      const c = this.run(bin, ["auth", "status"], { stdio: "ignore", env: this.childEnv() });
      c.once("error", () => ok(false));
      c.once("exit", (code) => ok(code === 0));
    });
  }

  childEnv() {
    const env = { ...this.env, OPENSKYDIVE_PORT: String(this.port()) };
    delete env.CLAUDECODE; // a service started from inside a Claude Code session is not part of it
    return env;
  }

  async start() {
    const bin = claudeBin(this.env);
    if (!bin) return (this.state = "missing");
    const turn = (this.turn = {}); // a later start or stop makes this one void
    if (!(await this.signedIn(bin))) return this.turn === turn ? (this.state = "signin") : this.state;
    if (this.turn !== turn || !this.wanted()) return this.state;
    const s = this.settings();
    mkdirSync(this.dir, { recursive: true });
    const config = join(this.dir, "hidden-mcp.json");
    writeFileSync(config, JSON.stringify({ mcpServers: { [SERVER]: { command: process.execPath, args: [BIN, "channel", "--tools-only"], env: { OPENSKYDIVE_PORT: String(this.port()) } } } }, null, 1));
    const child = this.run(bin, hiddenArgs(config, { model: s.claudeModel, effort: s.claudeEffort ?? configuredClaudeEffort(this.env) }),
      { cwd: this.dir, env: this.childEnv(), stdio: ["pipe", "pipe", "pipe"] });
    const born = Date.now();
    this.child = child;
    this.running = this.key();
    this.used = this.open = 0;
    this.detach = this.channel.join({ client: "claude-code", model: s.claudeModel, bridge: randomUUID(), write: (m) => this.write(child, m) });
    this.state = "ready";
    this.log(`claude: ready out of sight${s.claudeModel ? ` (${s.claudeModel})` : ""}`);
    let buf = "";
    child.stdout?.setEncoding("utf8").on("data", (d) => {
      buf += d;
      for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) this.event(child, buf.slice(0, i));
    });
    child.stderr?.setEncoding("utf8").on("data", (d) => this.log(`claude stderr: ${d.trim().slice(0, 300)}`));
    child.stdin?.on("error", (e) => this.log(`claude stdin: ${e.message}`));
    let over = false;
    const ended = (why) => {
      if (over) return;
      over = true;
      if (this.child !== child) return; // stopped on purpose
      this.release();
      this.quick = Date.now() - born < QUICK_EXIT_MS ? this.quick + 1 : 0;
      this.log(`claude: ended (${why})`);
      if (this.state === "signin") return;
      if (this.quick >= MAX_QUICK_EXITS) { this.state = "error"; return; }
      this.retry = setTimeout(() => { if (!this.child && this.wanted()) this.start(); }, this.retryMs);
      this.retry.unref?.();
    };
    child.once("error", (e) => ended(e.message));
    child.once("exit", (code) => ended(`exit ${code}`));
    return this.state;
  }

  write(child, msg) { this.open++; child.stdin.write(userLine(msg)); }

  event(child, line) {
    let e;
    try { e = JSON.parse(line); } catch { return; }
    if (e.type !== "result") return;
    this.open = Math.max(0, this.open - 1);
    const u = e.usage ?? {};
    this.used = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    this.log(`claude turn ${e.is_error ? "failed" : "done"} ${e.duration_ms ?? "?"}ms, ${e.num_turns ?? "?"} steps, ${this.used} tokens read`);
    if (e.is_error && /not logged in|\/login|authenticat/i.test(String(e.result ?? ""))) { this.state = "signin"; child.kill(); return; }
    // The usage of a turn adds up its steps, so it is divided by them for the history's own length.
    if (this.child === child && !this.open && this.used / Math.max(1, e.num_turns ?? 1) > RENEW_TOKENS) { this.log("claude: history is long, starting afresh"); this.stop(); this.start(); }
  }

  release() { this.child = null; this.detach?.(); this.detach = null; }

  stop() {
    this.turn = {};
    clearTimeout(this.retry);
    const c = this.child;
    this.release();
    c?.kill();
  }
}
