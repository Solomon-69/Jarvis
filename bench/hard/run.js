// node bench/hard/run.js <port> <label> [job ids…]: the hard jobs against a running service, one after another, each said once as if
// spoken. Writes <out>/<label>.jsonl, a line per job: time to the first passing check, time to the answer, the stages. It runs only
// while nobody uses the Mac (`jarvis queue -- node bench/hard/run.js …`) and waits between jobs when somebody comes back.
import { appendFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { idleSeconds } from "../../src/presence.js";
import { JOBS } from "./jobs.js";
import { DIR, fresh, osa, wait } from "./kit.js";

const [, , port, label, ...ids] = process.argv;
const BASE = `http://127.0.0.1:${port}`, OUT = process.env.HARD_OUT ?? ".", AWAY_S = Number(process.env.HARD_AWAY_S ?? 120), CAP = 120000;
mkdirSync(OUT, { recursive: true });
const post = (path, body) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

/** Nothing has been touched for the last seconds, in which this bench did nothing either; else waits until the Mac is free again. */
async function free() {
  await wait(2500);
  if ((idleSeconds() ?? 99) >= 2) return;
  console.log("someone is using the Mac: waiting");
  while ((idleSeconds() ?? 999) < AWAY_S) await wait(5000);
}

async function events(on) {
  const ctl = new AbortController(), res = await fetch(`${BASE}/events`, { signal: ctl.signal });
  (async () => { let buf = ""; try { for await (const c of res.body.pipeThrough(new TextDecoderStream())) { buf += c; for (let i; (i = buf.indexOf("\n\n")) >= 0; buf = buf.slice(i + 2)) { const l = buf.slice(0, i).split("\n").find((x) => x.startsWith("data:")); if (l) on(JSON.parse(l.slice(5))); } } } catch { /* closed */ } })();
  return () => ctl.abort();
}

/** Says one thing and waits for its answer. */
async function ask(words) {
  let id = null, final = null;
  const early = [], take = (e) => { if (id === null) return early.push(e); if (e.run_id === id && e.type === "final") final = e; };
  const close = await events(take);
  id = (await post("/agent", { instruction: words, thread: "new" })).run_id;
  early.forEach(take);
  for (const end = Date.now() + 60000; !final && Date.now() < end;) await wait(200);
  close();
  return final?.text ?? "";
}

async function one(job) {
  fresh();
  await job.ready?.();
  let id = null, final = null, calls = [];
  const early = [], take = (e) => { if (id === null) return early.push(e); if (e.run_id !== id) return; if (e.type === "tool" && e.state === "started") calls.push(e.name); if (e.type === "final") final = { ...e, at: Date.now() }; };
  const close = await events(take), t0 = Date.now();
  id = (await post("/agent", { instruction: job.say, thread: "new" })).run_id;
  early.forEach(take);
  let right = null, busy = false;
  const answerJob = !job.right || job.right.length > 0, right_ = job.right ?? (() => false);
  while (Date.now() - t0 < CAP && !(final && (right || job.after || Date.now() - final.at > 4000))) {
    if (!right && !busy && (final || !answerJob)) { busy = true; const t = Date.now(); Promise.resolve(right_(final?.text ?? "")).then((ok) => { if (ok) right ??= t; }).catch(() => {}).finally(() => { busy = false; }); }
    await wait(300);
  }
  if (!final && id) await post("/agent/stop", { run_id: id }).catch(() => {});
  close();
  if (job.after && final && job.after[1](await ask(job.after[0]))) right = final.at;
  const row = { label, id: job.id, pass: !!right, right_ms: right && right - t0, done_ms: final && final.at - t0, calls, stages: final?.stages ?? null, text: final?.text ?? "no answer" };
  appendFileSync(join(OUT, `${label}.jsonl`), JSON.stringify(row) + "\n");
  console.log(`${row.pass ? "PASS" : "FAIL"} ${job.id.padEnd(14)} right ${((row.right_ms ?? 0) / 1000).toFixed(1).padStart(5)} done ${((row.done_ms ?? 0) / 1000).toFixed(1).padStart(5)} s  ${calls.length} calls | ${row.text.replace(/\s+/g, " ").slice(0, 110)}`);
  await wait(300);
  await job.tidy?.();
  if (job.undo) await ask(job.undo);
}

const front = await osa('tell application "System Events" to get bundle identifier of first process whose frontmost is true');
for (const job of JOBS.filter((j) => !ids.length || ids.includes(j.id))) { await free(); await one(job).catch((e) => console.log("ERROR", job.id, e.message)); }
rmSync(DIR, { recursive: true, force: true });
if (front) await osa(`tell application id "${front}" to activate`);
const rows = readFileSync(join(OUT, `${label}.jsonl`), "utf8").trim().split("\n").map(JSON.parse), ok = rows.filter((r) => r.pass), t = ok.map((r) => Math.max(r.right_ms, 0)).sort((a, b) => a - b);
console.log(`${label}: ${ok.length}/${rows.length} right, median ${(t[t.length >> 1] / 1000).toFixed(1)} s, average ${(t.reduce((a, b) => a + b, 0) / t.length / 1000).toFixed(1)} s`);
