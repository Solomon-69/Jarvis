// Natural spoken voices, made on this computer by Supertonic 3 (31 languages) in the sherpa-onnx runtime the voice models already
// use. One download of 129 MB in Settings > Voice; until then, and for Chinese, the Mac's own voices speak (agent/mac-voice.js).
// The model runs in a child process that ends after a while without work, so its memory comes back.
import { existsSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { downloadFrom, extract } from "./fetch.js";

const WORKER = fileURLToPath(new URL("./natural-worker.js", import.meta.url));
const NAME = "sherpa-onnx-supertonic-3-tts-int8-2026-05-11";
export const PACK = { url: `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${NAME}.tar.bz2`, size: 128774318, sha256: "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427" };
const LANGS = new Set("en ko ja ar bg cs da de el es et fi fr hi hr hu id it lt lv nl pl pt ro ru sk sl sv tr uk vi".split(" "));
// The catalog voices (agent/voiceconf.js) as the pack's speakers.
const SPEAKER = { aurora: 0, willow: 1, lumen: 2, iris: 3, river: 5, atlas: 6, spark: 7, cedar: 8 };
const SPEED = { slow: 0.92, normal: 1.08, fast: 1.25 };

/** The text cut where a listener hears a pause, so the first words sound while the rest is still being made. */
export function pieces(text) {
  const out = [];
  for (const s of String(text).split(/(?<=[.!?…;:])\s+|\n+/).map((x) => x.trim()).filter(Boolean)) {
    if (out.length && out.at(-1).length < 25) out[out.length - 1] += ` ${s}`; else out.push(s);
  }
  return out;
}

export class NaturalVoice {
  constructor({ voices, pack = PACK, log = () => {}, worker = WORKER, idleMs = 10 * 60_000 }) { Object.assign(this, { voices, pack, log, workerPath: worker, idleMs, job: null, child: null, waiting: new Map(), seq: 0 }); }

  get dir() { return join(this.voices.dir, "natural", NAME); }
  installed() { return existsSync(join(this.dir, "vocoder.int8.onnx")) && this.voices.runtimeInstalled(); }
  state() { return { supported: !!this.voices.runtime, installed: this.installed(), size: this.pack.size, state: this.job?.state ?? "idle", progress: this.job?.progress ?? 0, error: this.job?.error ?? null }; }
  speaks(text, lang = "en") { return this.installed() && !/[\u3400-\u9fff]/.test(text.replace(/[\u3040-\u30ff]/g, "")) && LANGS.has(lang); }

  install() {
    if (!this.voices.runtime) throw new Error("not supported on this computer");
    if (this.job?.state === "downloading" || this.installed()) return;
    const job = this.job = { state: "downloading", progress: 0, error: null, abort: new AbortController() };
    job.done = this.run(job).then(() => { if (this.job === job) this.job = null; this.log("voice: natural voices installed"); }, (e) => {
      if (job.abort.signal.aborted) { this.job = null; return; }
      Object.assign(job, { state: "failed", error: e.message });
      this.log(`voice: natural voices not installed: ${e.message}`);
    });
  }
  cancel() { this.job?.abort.abort(); }
  remove() { this.cancel(); this.stop(); this.job = null; rmSync(join(this.voices.dir, "natural"), { recursive: true, force: true }); }

  async run(job) {
    const signal = job.abort.signal, parts = this.voices.runtime.packages.filter((p) => !this.voices.hasPart(p));
    const total = this.pack.size + parts.reduce((n, p) => n + p.size, 0);
    let before = 0;
    const progress = (n) => { job.progress = Math.min(0.99, (before + n) / total); };
    for (const p of parts) { await this.voices.fetchPart({ ...p, runtime: true }, null, signal, progress); before += p.size; }
    const root = join(this.voices.dir, "natural"), file = join(root, "pack.archive"), tmp = join(root, "unpacking");
    await downloadFrom([this.pack.url], file, { sha256: this.pack.sha256, signal, onProgress: progress });
    rmSync(tmp, { recursive: true, force: true });
    await extract(file, tmp);
    rmSync(this.dir, { recursive: true, force: true });
    renameSync(join(tmp, NAME), this.dir);
    rmSync(tmp, { recursive: true, force: true });
    rmSync(file, { force: true });
  }

  /** The worker with the model loaded. */
  start() {
    if (this.child) return this.child.ready;
    const p = fork(this.workerPath, [], { serialization: "advanced", stdio: ["ignore", "ignore", "pipe", "ipc"], windowsHide: true });
    const child = this.child = { p };
    p.stderr.on("data", (d) => this.log(`natural voice: ${String(d).trim().slice(0, 200)}`));
    p.on("message", (m) => { const w = this.waiting.get(m.id); this.waiting.delete(m.id); if (m.error) w?.fail(new Error(m.error)); else w?.ok(m.pcm); });
    p.on("exit", () => { if (this.child === child) this.child = null; for (const w of this.waiting.values()) w.fail(new Error("the natural voice stopped")); this.waiting.clear(); });
    child.ready = this.ask({ load: { runtime: this.voices.runtimeDir(), dir: this.dir } });
    child.ready.catch(() => this.stop());
    return child.ready;
  }

  ask(msg) {
    const id = ++this.seq;
    return new Promise((ok, fail) => { this.waiting.set(id, { ok, fail }); this.child.p.send({ id, ...msg }); });
  }

  /** PCM16 mono 24 kHz of `text`, like mac-voice.js synthesize. */
  async synthesize(text, { name = "aurora", pace = "normal", lang = "en" } = {}) {
    await this.start();
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), this.idleMs);
    this.idle.unref?.();
    return Buffer.from(await this.ask({ say: { text, sid: SPEAKER[name] ?? 0, speed: SPEED[pace] ?? SPEED.normal, lang } }));
  }

  stop() { clearTimeout(this.idle); const c = this.child; this.child = null; c?.p.kill(); }
}
