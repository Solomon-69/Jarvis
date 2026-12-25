// The brains on this Mac: which models are suggested, which are downloaded, the downloads in progress and the one in use.
// Everything lives in <state dir>/brains: engine/<version>/ (llama.cpp), models/<id>/ (the files) and mine.json (models the user
// found by searching). Downloads come from Hugging Face and GitHub, only when the user presses Download, and are checked by sha256.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import { totalmem } from "node:os";
import { basename, join } from "node:path";
import { extract } from "../voice/fetch.js";
import { BRAINS, RUNTIME, fit, recommend, totalSize } from "./catalog.js";
import { fetchModel } from "./download.js";
import { Engine } from "./engine.js";
import { fileUrl, hubFiles, searchHub } from "./hub.js";

export const PROVIDER = "on-this-mac";
const SPARE = 5e9; // bytes that stay free on the disk
const ID = /^[a-z0-9][a-z0-9._-]{0,80}$/;

export class Brains {
  constructor({ dir, log = () => {}, memGB = Math.round(totalmem() / 2 ** 30), catalog = BRAINS, runtime = RUNTIME, engine, fetchImpl, supported = process.platform === "darwin" && process.arch === "arm64" }) {
    Object.assign(this, { dir, log, memGB, catalog, runtime, supported, fetchImpl, engine: engine ?? new Engine({ dir, log }), jobs: new Map() });
  }

  mine() { try { return JSON.parse(readFileSync(join(this.dir, "mine.json"), "utf8")); } catch { return []; } }
  saveMine(list) { mkdirSync(this.dir, { recursive: true }); writeFileSync(join(this.dir, "mine.json"), JSON.stringify(list, null, 2)); }
  entry(id) { return this.catalog.find((e) => e.id === id) ?? this.mine().find((e) => e.id === id) ?? null; }
  path(e, f) { return join(this.dir, "models", e.id, basename(f.file)); }
  installed(e) { return e.files.every((f) => existsSync(this.path(e, f))); }
  binary() {
    const dir = join(this.dir, "engine", this.runtime.version);
    const at = existsSync(dir) ? readdirSync(dir).map((n) => join(dir, n, "llama-server")).find((p) => existsSync(p)) : null;
    return at ?? null;
  }

  list() {
    const best = recommend(this.memGB, this.catalog);
    const row = (e, own) => {
      const job = this.jobs.get(e.id), on = this.engine.model?.id === e.id;
      return { id: e.id, name: e.name, maker: e.maker, licence: e.licence ?? null, repo: e.repo, detail: e.detail ?? "", size: totalSize(e), smart: e.smart ?? 0, fast: e.fast ?? 0, own,
        fit: fit(e.load, this.memGB), recommended: e.id === best, installed: this.installed(e), state: job?.state ?? "idle", progress: job?.progress ?? 0, error: job?.error ?? (on ? this.engine.error : null), running: on ? this.engine.state : null };
    };
    return { supported: this.supported, memory: this.memGB, active: this.engine.model?.id ?? null, models: [...this.catalog.map((e) => row(e, false)), ...this.mine().map((e) => row(e, true))] };
  }

  search(q) { return searchHub(q, { fetchImpl: this.fetchImpl }); }

  /** The sizes one found model comes in, each with how it fits this Mac, and the one to take: the largest that fits well. */
  async files(repo) {
    const { files } = await hubFiles(repo, { fetchImpl: this.fetchImpl });
    const rated = files.map((f) => ({ ...f, fit: fit(f.size / 1e9, this.memGB) }));
    const good = rated.filter((f) => f.fit === "good" && !/^(?:BF16|F16|F32)$/i.test(f.quant));
    return { repo, files: rated, best: (good.at(-1) ?? rated[0])?.file ?? null };
  }

  /** Keeps a found file as a model of the user's own and starts its download. */
  async add(repo, file) {
    const found = (await hubFiles(repo, { fetchImpl: this.fetchImpl })).files.find((f) => f.file === file);
    if (!found) throw new Error("That file is not in this model.");
    const id = `${repo.split("/")[1]}-${found.quant}`.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").slice(0, 80);
    if (!this.entry(id)) this.saveMine([...this.mine(), { id, name: repo.split("/")[1].replace(/[-_.]gguf$/i, "").replaceAll("-", " "), maker: repo.split("/")[0], repo, load: found.size / 1e9, detail: found.quant, files: [{ file, size: found.size, sha256: found.sha256 }] }]);
    this.install(id);
    return id;
  }

  /** Starts a download and returns at once; list() shows how far it is. */
  install(id) {
    const e = this.entry(id);
    if (!e || !ID.test(id)) throw new Error(`unknown model: ${id}`);
    if (!this.supported) throw new Error("Models on this computer need a Mac with Apple silicon.");
    if (this.jobs.get(id)?.state === "downloading") return;
    const left = totalSize(e) - e.files.reduce((n, f) => n + (existsSync(this.path(e, f)) ? f.size : 0), 0);
    mkdirSync(this.dir, { recursive: true });
    const disk = statfsSync(this.dir), free = disk.bavail * disk.bsize;
    if (free < left + SPARE) throw new Error(`Not enough space: this model needs ${Math.ceil((left + SPARE) / 1e9)} GB free, and this Mac has ${Math.floor(free / 1e9)} GB.`);
    const job = { state: "downloading", progress: 0, error: null, abort: new AbortController() };
    this.jobs.set(id, job);
    job.done = this.run(e, job).then(() => { this.jobs.delete(id); this.log(`brain: downloaded ${id}`); return true; }, (err) => {
      const cancelled = job.abort.signal.aborted;
      Object.assign(job, { state: cancelled ? "idle" : "failed", error: cancelled ? null : err.message });
      if (cancelled) this.jobs.delete(id);
      this.log(`brain: ${id} not downloaded: ${cancelled ? "cancelled" : err.message}`);
      return false;
    });
  }

  async run(e, job) {
    const { signal } = job.abort, opts = { signal, ...(this.fetchImpl && { fetchImpl: this.fetchImpl }) };
    await (this.runtimeJob ??= this.getRuntime(opts).finally(() => { this.runtimeJob = null; }));
    const total = totalSize(e);
    let before = 0;
    for (const f of e.files) {
      const at = this.path(e, f);
      if (!existsSync(at)) await fetchModel(fileUrl(e.repo, f.file), at, { ...opts, sha256: f.sha256, size: f.size, onProgress: (n) => { job.progress = Math.min(0.999, (before + n) / total); } });
      before += f.size;
      job.progress = Math.min(0.999, before / total);
    }
  }

  async getRuntime(opts) {
    if (this.binary()) return;
    const file = join(this.dir, "engine.tar.gz"), dir = join(this.dir, "engine", this.runtime.version), tmp = `${dir}.new`;
    await fetchModel(this.runtime.url, file, { ...opts, sha256: this.runtime.sha256, size: this.runtime.size });
    rmSync(tmp, { recursive: true, force: true });
    await extract(file, tmp);
    rmSync(dir, { recursive: true, force: true });
    renameSync(tmp, dir);
    rmSync(file, { force: true });
    if (!this.binary()) throw new Error("The engine did not unpack.");
  }

  cancel(id) { this.jobs.get(id)?.abort.abort(); }

  /** Loads a downloaded model. Resolves when it can answer. */
  async use(id) {
    const e = this.entry(id);
    if (!e || !this.installed(e)) throw new Error("This model is not downloaded yet.");
    if (!this.binary()) await this.getRuntime({});
    await this.engine.start(this.binary(), { id, file: this.path(e, e.files[0]) });
  }

  remove(id) {
    const e = this.entry(id);
    if (!e || !ID.test(id)) return;
    this.cancel(id);
    this.jobs.delete(id);
    if (this.engine.model?.id === id) this.engine.stop();
    rmSync(join(this.dir, "models", id), { recursive: true, force: true });
    if (!this.catalog.includes(e)) this.saveMine(this.mine().filter((m) => m.id !== id));
  }

  stop() { for (const j of this.jobs.values()) j.abort.abort(); this.engine.stop(); }
}
