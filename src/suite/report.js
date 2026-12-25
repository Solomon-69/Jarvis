// results.csv (one row for each try) and summary.md of a test run.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HEAD = ["id", "test", "pass or fail", "seconds", "method", "note"];
const cell = (v) => { const s = String(v ?? "").replace(/\s+/g, " ").trim(); return /[",]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
export const csvRow = (r) => HEAD.map((h) => cell(r[h] ?? (h === "pass or fail" ? (r.pass === null ? "skipped" : r.pass ? "pass" : "fail") : h === "seconds" ? (r.ms / 1000).toFixed(2) : ""))).join(",");

const cellsOf = (line) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, "").replaceAll('""', '"'));

export class Results {
  constructor(dir, { goOn = false } = {}) {
    this.file = join(dir, "results.csv");
    this.rows = [];
    this.done = new Set();
    if (goOn && existsSync(this.file)) for (const l of readFileSync(this.file, "utf8").split("\n").slice(1)) { const id = /^(\d+\.\d+),/.exec(l)?.[1]; if (id && !/,skipped,|,fail,.*(?:screen (?:is |was )?lock|password field)/i.test(l)) this.done.add(id); }
    else writeFileSync(this.file, `${HEAD.join(",")}\n`);
    this.text = readFileSync(this.file, "utf8");
  }
  /** The rows of the run that is continued, with what the list says of each test: the summary and the speed rounds count them too. */
  recall(tests) {
    for (const line of this.text.split("\n").slice(1)) {
      const [id, , verdict, seconds, method, note] = cellsOf(line), t = tests.find((x) => x.id === id);
      if (t && this.done.has(id)) this.rows.push({ ...t, pass: verdict === "pass", ms: Number(seconds) * 1000, method, note, round: 0 });
    }
  }
  add(r) { this.rows.push(r); writeFileSync(this.file, (this.text += `${csvRow(r)}\n`)); return r; } // whole each time: a test may have moved the file
}

export const median = (list) => { const a = [...list].sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
const sec = (ms) => (ms === null ? "-" : `${(ms / 1000).toFixed(2)} s`);

/** rows: every try; `best`: id -> the fastest pass of the speed rounds. */
export function summary({ rows, rounds = [], needs = [], paintings = [], stopped = "", started }) {
  const last = new Map();
  for (const r of rows) if (!r.round) last.set(r.id, r);
  const all = [...last.values()], cats = [...new Set(all.map((r) => r.cat))];
  const best = new Map();
  for (const r of rows) if (r.pass && r.round) best.set(r.id, Math.min(best.get(r.id) ?? Infinity, r.ms));
  const after = (r) => Math.min(r.ms, best.get(r.id) ?? Infinity);
  const passed = all.filter((r) => r.pass), failed = all.filter((r) => r.pass === false), skipped = all.filter((r) => r.pass === null);
  const line = (r) => `- ${r.id} ${r.test}: ${r.note || "no reason noted"}`;
  const out = ["# Jarvis test run", "", `${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped, in ${Math.round((Date.now() - started) / 60000)} minutes.${stopped ? ` ${stopped}` : ""}`,
    `Middle time of a pass: ${sec(median(passed.map((r) => r.ms)))} at first, ${sec(median(passed.map(after)))} after the speed rounds. Slowest: ${sec(passed.length ? Math.max(...passed.map(after)) : null)}.`, "",
    "| Category | Pass | Fail | Middle time before | after |", "| --- | --- | --- | --- | --- |",
    ...cats.map((c) => { const of = all.filter((r) => r.cat === c), p = of.filter((r) => r.pass); return `| ${c} | ${p.length} | ${of.filter((r) => r.pass === false).length} | ${sec(median(p.map((r) => r.ms)))} | ${sec(median(p.map(after)))} |`; })];
  const how = [...new Set(passed.map((r) => r.method))].map((m) => `${m}: ${passed.filter((r) => r.method === m).length}`);
  if (how.length) out.push("", `How the passes were done: ${how.join(", ")}.`);
  if (rounds.length) out.push("", "## Speed rounds", ...rounds.map((r, i) => `- Round ${i + 1}: ${r.n} tests again, middle time ${sec(r.before)} before and ${sec(r.after)} now`));
  if (failed.length) out.push("", "## Fix first", ...failed.map(line));
  if (needs.length) out.push("", "## Needs you", ...[...new Set(needs)].map((n) => `- ${n}`));
  if (skipped.length) out.push("", "## Skipped", ...skipped.map(line));
  if (paintings.length) out.push("", "## Paintings", ...paintings.map((p) => `- ${p.title}: ${p.ok ? "saved" : `not saved (${p.note})`}`));
  return `${out.join("\n")}\n`;
}
