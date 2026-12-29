// An agent of the user's own that decides the command bar's tasks, kept running out of sight by the service: Claude Code
// (claude-hidden.js), Codex with a ChatGPT plan (codex-hidden.js) or Antigravity with a Google account (gemini-hidden.js).
// This file is what they share: started and stopped with the settings, one session at a time, started again when it ends.
// The person signs in themselves with that program's own sign-in, which this app never reads, copies or stores; the
// program talks to its maker by itself. A subclass says how its program is found, started and spoken to.
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

export const BIN = fileURLToPath(new URL("../../bin/openskydive.js", import.meta.url));
const QUICK_EXIT_MS = 10000; // a session that ends sooner than this never worked
const MAX_QUICK_EXITS = 3;
const SPENT_MS = 30 * 60_000; // tried again after this long when the program does not say when the plan has room

/** The first place of the usual ones where the program is installed, or null. */
export function findBin(name, env = process.env, exists = existsSync, more = [], list = readdirSync) {
  const home = env.HOME || homedir(), nvm = join(home, ".nvm/versions/node");
  let versions = [];
  try { versions = list(nvm).sort((a, b) => b.localeCompare(a, "en", { numeric: true })); } catch { /* no nvm */ }
  // Then where Node's version managers and package installers put it, nvm's newest Node first.
  const managed = [...versions.map((v) => join(nvm, v, "bin")), ...[".volta/bin", ".npm-global/bin", ".bun/bin", ".asdf/shims", ".local/share/mise/shims"].map((d) => join(home, d))];
  return [join(home, ".local/bin", name), join("/opt/homebrew/bin", name), join("/usr/local/bin", name), ...more, ...managed.map((d) => join(d, name))]
    .find((p) => exists(p)) ?? null;
}

export class HiddenAgent {
  // settings: () => the agent settings now; port: () => the service's port.
  constructor({ channel, settings, port, log = () => {}, env = process.env, run = spawn, dir = this.constructor.dir(), retryMs = 2000 }) {
    Object.assign(this, { channel, settings, port, log, env, run, dir, retryMs });
    this.state = "off"; // off | missing | signin | ready | error | spent (the plan is used up until this.until)
    this.plan = null; // {hours, week}: how full the plan is, 0 to 1, and resetsAt, as the program itself says
    this.child = null;
    this.quick = 0;
    this.used = 0;
    this.open = 0; // tasks sent whose turn has not ended
  }

  // What a subclass gives: name (log), client (who the channel says is attached), picked(s), key(s), bin(), statusArgs, launch(bin, s),
  // write(child, msg), event(child, line); greet(child, s) when the program wants more than its arguments first.
  picked(s) { return s.hiddenAgent === this.id; }
  key() { return ""; }
  greet() {}

  wanted() { const s = this.settings(); return this.picked(s) && s.decider !== "local"; }

  // Brings the session in line with the settings: started, stopped, or started again with another model or effort.
  async sync() {
    if (!this.wanted()) { this.stop(); this.state = "off"; return this.state; }
    if (this.state === "spent" && this.until > Date.now() && this.spentKey === this.key(this.settings())) return this.state;
    if (this.child && this.running === this.key(this.settings())) return this.state;
    this.stop();
    this.quick = 0;
    return this.start();
  }

  signedIn(bin) {
    if (!this.statusArgs) return Promise.resolve(true);
    return new Promise((ok) => {
      const c = this.run(bin, this.statusArgs, { stdio: "ignore", env: this.childEnv() });
      c.once("error", () => ok(false));
      c.once("exit", (code) => ok(code === 0));
    });
  }

  childEnv() {
    const env = { ...this.env, OPENSKYDIVE_PORT: String(this.port()) };
    delete env.CLAUDECODE; // a service started from inside a Claude Code session is not part of it
    // A program installed with npm starts "env node", which lies beside it; the app's own PATH has none.
    const bin = this.bin?.();
    if (bin) env.PATH = [env.PATH, dirname(bin)].filter(Boolean).join(delimiter);
    return env;
  }

  async start() {
    const bin = this.bin();
    if (!bin) return (this.state = "missing");
    const turn = (this.turn = {}); // a later start or stop makes this one void
    if (!(await this.signedIn(bin))) return this.turn === turn ? (this.state = "signin") : this.state;
    if (this.turn !== turn || !this.wanted()) return this.state;
    const s = this.settings(), model = this.model?.(s);
    let child;
    try { child = this.launch(bin, s); } catch (e) { this.log(`${this.name}: ${e.message}`); return (this.state = "error"); }
    const born = Date.now();
    this.child = child;
    this.running = this.key(s);
    this.used = this.open = 0;
    this.detach = this.channel.join({ client: this.client, model: this.shown?.(model) ?? model, view: this.newView?.(model), bridge: randomUUID(), ...(this.alive && { alive: () => this.alive(child), net: () => Date.now() - (this.netAt ?? 0) }), ...(this.stopTurn && { stopTurn: () => this.stopTurn(child) }), ...(this.owesReading && { owesReading: () => this.child === child && this.owesReading() }), write: (m) => { this.open++; this.write(child, m); } });
    if (this.until) { this.until = 0; this.channel.back?.(); }
    this.state = "ready";
    this.log(`${this.name}: ready out of sight${model ? ` (${model})` : ""}`);
    let buf = "";
    child.stdout?.setEncoding("utf8").on("data", (d) => {
      buf += d;
      for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) this.line(child, buf.slice(0, i));
    });
    child.stderr?.setEncoding("utf8").on("data", (d) => this.log(`${this.name} stderr: ${d.trim().slice(0, 300)}`));
    child.stdin?.on("error", (e) => this.log(`${this.name} stdin: ${e.message}`));
    let over = false;
    const ended = (why) => {
      if (over) return;
      over = true;
      if (this.child !== child) return; // stopped on purpose
      this.release();
      this.quick = Date.now() - born < QUICK_EXIT_MS ? this.quick + 1 : 0;
      this.log(`${this.name}: ended (${why})`);
      if (this.state === "signin") return;
      if (this.quick >= MAX_QUICK_EXITS) { this.state = "error"; return; }
      this.retry = setTimeout(() => { if (!this.child && this.wanted()) this.start(); }, this.retryMs);
      this.retry.unref?.();
    };
    child.once("error", (e) => ended(e.message));
    child.once("exit", (code) => ended(`exit ${code}`));
    this.greet(child, s);
    return this.state;
  }

  line(child, text) {
    let e;
    try { e = JSON.parse(text); } catch { return; }
    this.event(child, e);
  }

  /** Signed out while it ran: nothing more until the person has signed in. */
  signedOut(child) { this.state = "signin"; child.kill(); }

  /** The person's plan is used up: the task is not left hanging, what comes next goes to the free model on this Mac, and the session comes
   *  back by itself once the plan has room again. */
  spent(child, until = Date.now() + SPENT_MS) {
    if (this.child !== child || this.state === "spent") return;
    Object.assign(this, { until: Math.max(until, Date.now() + 60_000), spentKey: this.key(this.settings()) });
    this.log(`${this.name}: the plan is used up until ${new Date(this.until).toISOString()}`);
    this.channel.spent?.(this.until);
    this.stop();
    this.state = "spent";
    this.channel.lastDetach = 0; // nobody to wait for
    this.retry = setTimeout(() => { if (!this.child && this.wanted()) this.start(); }, Math.min(this.until - Date.now(), 2 ** 31 - 1));
    this.retry.unref?.();
  }

  /** Between tasks, once the history only makes each step slower. */
  renew() { this.log(`${this.name}: history is long, starting afresh`); this.stop(); this.start(); }

  release() { this.child = null; this.detach?.(); this.detach = null; }

  stop() {
    this.turn = {};
    clearTimeout(this.retry);
    const c = this.child;
    this.release();
    c?.kill();
  }
}

/** The agents the app can keep out of sight; at most one of them is picked. */
export class HiddenAgents {
  constructor(list) { this.list = list; }
  get(id) { return this.list.find((a) => a.id === id); }
  async sync() { await Promise.all(this.list.map((a) => a.sync())); }
  stop() { for (const a of this.list) a.stop(); }
  states() { return Object.fromEntries(this.list.map((a) => [a.id, a.state])); }
}
