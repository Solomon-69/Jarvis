// How quick Jarvis is in everyday use: one line for each request, on this Mac only (latency.jsonl beside the log), never a word of what was
// said, typed or shown. `heard`: from the last word that arrived to the start; `first`: from the start to the first thing it does; `done`:
// to the answer; `how`: "at once" (patterns, no model) or the name of the brain; `slow`: the three slowest tools with their time.
import { appendFileSync, existsSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

const MOST_BYTES = 2_000_000, OPEN = 40;

export class Latency {
  constructor({ dir, how = () => null, now = Date.now }) { Object.assign(this, { file: dir && join(dir, "latency.jsonl"), how, now }); this.runs = new Map(); this.spoke = 0; }

  /** A part of what they say has arrived. */
  heard() { this.spoke = this.now(); }

  see(e) {
    if (!e?.run_id) return;
    const t = e.t ?? this.now();
    let r = this.runs.get(e.run_id);
    if (!r) { r = { t0: t, heard: this.spoke && t - this.spoke < 10_000 ? t - this.spoke : null, first: null, turns: 0, tools: [], began: new Map() }; this.runs.set(e.run_id, r); if (this.runs.size > OPEN) this.runs.delete(this.runs.keys().next().value); }
    if (e.type === "turn") r.turns += 1;
    if (e.type === "tool" && e.state === "started") { r.first ??= t - r.t0; r.began.set(e.name, t); }
    if (e.type === "tool" && e.state !== "started" && r.began.has(e.name)) { r.tools.push([e.name, t - r.began.get(e.name)]); r.began.delete(e.name); }
    if (e.type !== "final") return;
    this.runs.delete(e.run_id);
    this.write({ at: new Date(t).toISOString(), how: this.how(e.run_id) ?? "at once", heard: r.heard, first: r.first, done: t - r.t0, turns: r.turns, tools: r.tools.length, slow: [...r.tools].sort((a, b) => b[1] - a[1]).slice(0, 3), ok: e.ok !== false });
  }

  write(line) {
    if (!this.file) return;
    try {
      if (existsSync(this.file) && statSync(this.file).size > MOST_BYTES) renameSync(this.file, `${this.file}.old`);
      appendFileSync(this.file, `${JSON.stringify(line)}\n`, { mode: 0o600 });
    } catch { /* a full disk stops no task */ }
  }
}
