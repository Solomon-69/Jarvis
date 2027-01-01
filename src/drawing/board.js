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
