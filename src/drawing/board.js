// The program that opens the drawing board and draws on it with Jarvis's own mouse (draw/): found, started, and talked to line by line.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const HERE = dirname(fileURLToPath(import.meta.url));
export function drawProgram({ platform = process.platform, env = process.env, exists = existsSync } = {}) {
  if (platform !== "darwin") return null;
  return [env.JARVIS_DRAW, join(HERE, "../../../../Helpers/JarvisDraw"), "/Applications/Jarvis.app/Contents/Helpers/JarvisDraw", join(HERE, "../../draw/.build/release/JarvisDraw")].find((p) => p && exists(p)) ?? null;
}

const WAKE_MS = 180000;
/** The Mac's reader of letters takes up to a minute the first time a new version uses it, too long for a drawing that waits to hear whether its photo has a watermark
 *  (1 Jan 2027: every good photo was left and a wrong one drawn). So it is made ready, out of sight, when Jarvis starts. Only Jarvis's own helper knows how. */
export function wakeReader({ program = join(HERE, "../../../../Helpers/JarvisDraw"), run = spawn, there = existsSync, log } = {}) {
  if (!there(program)) return null;
  const t = Date.now(), child = run(program, ["--wake"], { stdio: "ignore", timeout: WAKE_MS });
  child.on("error", (e) => log?.(`drawing: the reader of letters did not wake: ${e.message}`));
  child.on("exit", (code) => log?.(`drawing: the reader of letters is ${code === 0 ? "awake" : "not awake"} after ${Date.now() - t} ms`));
  child.unref?.();
  return child;
}

/** One board. `next(...events)` waits for one of these events; "closed" and "error" always end a wait. It stays open when Jarvis quits. */
export class DrawingBoard {
  constructor(program, args = [], { launch = spawn, log } = {}) {
    this.closed = false; this.waiting = new Set(); this.log = log;
    this.child = launch(program, args, { stdio: ["pipe", "pipe", "ignore"], detached: true });
    this.child.unref?.();
    this.child.stdin.on("error", () => {}); // it was closed
    this.child.on("error", (e) => { this.crashed = !this.closed; this.#heard({ event: "closed", why: e.message }); });
    this.child.on("exit", (code, by) => { this.crashed = !!(code || by) && !this.closed; this.#heard({ event: "closed", ...(this.crashed && { why: `it stopped by itself (${by ?? code})` }) }); }); // closed by the user it ends with 0
    createInterface({ input: this.child.stdout }).on("line", (l) => { try { this.#heard(JSON.parse(l)); } catch { /* no event */ } });
  }
  #heard(e) {
    if (e.event === "closed") { if (this.closed) return; this.closed = true; }
    const { scores: _s, pictures: _p, parts: _q, words: _w, why, ...short } = e;
    this.log?.(`drawing: ${JSON.stringify(typeof why === "string" ? { ...short, why } : short)}`);
    for (const w of [...this.waiting]) if (w.for.has(e.event) || e.event === "closed" || e.event === "error") { this.waiting.delete(w); w.ok(e); }
  }
  next(...events) {
    if (this.closed) return Promise.resolve({ event: "closed" });
    return new Promise((ok) => this.waiting.add({ for: new Set(events), ok }));
  }
  tell(what) { if (!this.closed && this.child.stdin.writable) this.child.stdin.write(`${JSON.stringify(what)}\n`); }
}
