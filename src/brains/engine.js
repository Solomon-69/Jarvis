// Runs one downloaded model on this Mac with llama.cpp's own server (MIT), which listens on 127.0.0.1 only. It starts when a model
// is picked and with the service, gives the memory back after a while without work, and stops with the service. A pid file lets the
// next start end one that a crash left behind.
import { connect } from "node:net";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";

export const BRAIN_PORT = Number(process.env.OPENSKYDIVE_BRAIN_PORT) || 18970;
const SLEEP_AFTER_S = 20 * 60;
const LOAD_MS = 180_000;

export const engineArgs = ({ file, port, ctx = 16384 }) => ["-m", file, "--host", "127.0.0.1", "--port", String(port), "--alias", "cielito", "-np", "1", "-ngl", "99", "-c", String(ctx),
  "--jinja", "--no-webui", "--offline", "--reasoning", "off", "--sleep-idle-seconds", String(SLEEP_AFTER_S), "--cache-ram", "512"]; // old requests kept in memory: 8 GB unless told

export class Engine {
  constructor({ dir, log = () => {}, port = BRAIN_PORT, spawnImpl = spawn }) { Object.assign(this, { dir, log, port, spawnImpl, child: null, model: null, state: "off", error: null }); }

  get url() { return `http://127.0.0.1:${this.port}/v1`; }
  get pidFile() { return join(this.dir, "engine.pid"); }

  /** Ends a server a crashed service left running: only the process whose command is this engine. */
  reap() {
    if (!existsSync(this.pidFile)) return;
    const pid = Number(readFileSync(this.pidFile, "utf8"));
    rmSync(this.pidFile, { force: true });
    try { if (pid > 1 && execFileSync("/bin/ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" }).includes(`${this.dir}/`)) process.kill(pid, "SIGKILL"); } catch { /* gone */ }
  }

  /** Nobody else answers on the port: a server still ending there would pass for the new one. */
  async portFree() {
    for (let i = 0; i < 40; i++) {
      const taken = await new Promise((ok) => { const s = connect({ host: "127.0.0.1", port: this.port }); s.once("connect", () => { s.destroy(); ok(true); }); s.once("error", () => ok(false)); });
      if (!taken) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("Another program uses the port of the model.");
  }

  /** The server running `model` ({id, file}); starting it again for the same model costs nothing. */
  async start(binary, model) {
    if (this.child && this.model?.id === model.id) return this.ready;
    this.stop();
    this.reap();
    Object.assign(this, { model, state: "loading", error: null });
    const t0 = Date.now(), turn = this.turn = {};
    try { await this.portFree(); } catch (e) { if (this.turn === turn) Object.assign(this, { state: "failed", error: e.message }); throw e; }
    if (this.turn !== turn) return this.ready; // another model was picked meanwhile
    const child = this.spawnImpl(binary, engineArgs({ ...model, port: this.port }), { stdio: ["ignore", "ignore", "pipe"], cwd: dirname(binary) });
    this.child = child;
    mkdirSync(this.dir, { recursive: true });
    if (child.pid) writeFileSync(this.pidFile, String(child.pid));
    let tail = "";
    child.stderr?.on("data", (d) => { tail = (tail + d).slice(-4000); });
    const gone = new Promise((_, reject) => {
      child.on("error", reject);
      child.on("exit", (code) => {
        if (this.child === child) { this.child = null; this.state = this.state === "loading" ? "failed" : "off"; rmSync(this.pidFile, { force: true }); }
        reject(new Error(/unknown model architecture/.test(tail) ? "This model is newer than the engine; it cannot run here yet." : /failed to allocate|out of memory|insufficient/i.test(tail) ? "This Mac does not have enough free memory for this model." : `The model stopped while loading (${code}).`));
      });
    });
    gone.catch(() => {});
    this.ready = Promise.race([gone, this.healthy(t0)]).then(() => { this.state = "ready"; this.log(`brain: ${model.id} ready in ${Date.now() - t0} ms`); }, (e) => {
      if (this.child === child) this.stop();
      if (this.model === model) { this.state = "failed"; this.error = e.message; }
      this.log(`brain: ${model.id} not started: ${e.message}; ${tail.split("\n").filter((l) => / E /.test(l)).pop() ?? ""}`);
      throw e;
    });
    this.ready.catch(() => {});
    return this.ready;
  }

  async healthy(t0) {
    while (Date.now() - t0 < LOAD_MS) {
      const ok = await fetch(`http://127.0.0.1:${this.port}/health`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
      if (ok) return;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("The model took too long to load.");
  }

  stop() {
    this.turn = null;
    const child = this.child;
    this.child = null;
    if (child) { child.kill("SIGKILL"); rmSync(this.pidFile, { force: true }); }
    this.state = "off";
    this.model = null;
  }
}
