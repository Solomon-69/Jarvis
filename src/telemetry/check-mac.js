// "Check this Mac": one press in Settings, about two minutes, and a page of numbers that says where the seconds go on this Mac. Solomon's second
// Mac felt ten times slower, and nobody could say whether it was the memory, the hearing, the screen, the AI or an old version (29 Dec 2026).
// Only numbers and names of models: never a word from the screen, no account, no file, no name of the user or of the Mac.
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, homedir, loadavg, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { limitFor, macFacts } from "../agent/app-limit.js";
import { comparison, lightWays } from "./compare-mac.js";

const LIMIT_MS = 45_000, TIMES = 5;
const CALC = "Calculator", DICT = "Dictionary";
/** The same ten on every Mac. What they open is closed at the end, unless it was open before. */
export const REQUESTS = ["What time is it?", "What is 17 times 23?", `Open ${CALC}`, `In ${CALC} work out 48 times 12 by pressing the buttons`, "What is the capital of Australia?",
  "Say in one sentence why the sky is blue.", `Open ${DICT} and look up the word serendipity`, "Say a rhyme of two lines about a fox.", `Close ${DICT}`, `Close ${CALC}`];
const SITES = { Anthropic: "https://api.anthropic.com/", OpenAI: "https://chatgpt.com/favicon.ico", Apple: "https://www.apple.com/library/test/success.html" };

const sh = (cmd, args) => new Promise((ok) => execFile(cmd, args, { timeout: 8000 }, (e, out) => ok(e ? "" : String(out).trim())));
export const middle = (list) => { const s = list.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const timed = async (job) => { const t = performance.now(); try { await job(); return performance.now() - t; } catch { return NaN; } };
const often = async (job, n = TIMES) => { const all = []; for (let i = 0; i < n; i++) all.push(await timed(job)); return middle(all); };

/** How long at least one of these was going on: two tools at once count once. */
export function covered(spans) {
  let sum = 0, end = -Infinity;
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) { sum += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); }
  return sum;
}

const INNER = /^(?:turn \d+|steered|verifying|wrapping up)$/; // where a request stands, not who thinks about it
/** The brain inside Jarvis that had the request; nothing for a fixed command, and for Claude or ChatGPT, who name themselves. */
const brainOf = (run) => (run?.brain?.model && run.brain.model !== "instant" ? `${run.brain.name} (${run.brain.model})`.slice(0, 60) : null);

/** What of the first spans lies inside the second ones. */
export const inside = (spans, outer) => covered(spans.flatMap(([a, b]) => outer.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]).filter(([x, y]) => y > x)));

/** One request, split in three: waiting for the AI; work on this Mac (its helper reads the screen, clicks, types: a slower Mac loses here); and the rest
 * of the steps, which is waiting for the app or the website. */
async function ask(runs, words, signal, x) {
  const began = new Map(), spans = [], t0 = Date.now();
  let first = null, id = null, who = null;
  const see = (e) => {
    if (id !== null && e.run_id !== id) return;
    if (e.type === "status" && e.state === "planning" && e.message && !INNER.test(e.message)) who = String(e.message).slice(0, 60); // the brain that really has this request, whatever Settings says
    if (e.type !== "tool") return;
    const t = Date.now();
    if (e.state === "started") { first ??= t - t0; began.set(e.name, t); } else if (began.has(e.name)) { spans.push([began.get(e.name), t]); began.delete(e.name); }
  };
  runs.subs.add(see);
  const mac = [], own = x && Object.hasOwn(x, "op"), op = x?.op;
  if (typeof op === "function") x.op = async function timedOp(...a) { const t = Date.now(); try { return await op.apply(this, a); } finally { mac.push([t, Date.now()]); } };
  try {
    const run = runs.start(words, { thread: "new", speak: false });
    id = run.id;
    // Handed over to the AI, the request goes on as another run with the same number.
    const now = () => runs.runs?.get(id) ?? run, over = () => { const r = now(); return r.result && !r.brain?.left ? r.result : null; };
    for (const end = t0 + LIMIT_MS; !over() && Date.now() < end && !signal.aborted;) await new Promise((ok) => setTimeout(ok, 20));
    const result = over();
    const all = Date.now() - t0, acting = covered(spans), here = inside(mac, spans);
    if (!result) runs.stop();
    return { words, all, first, acting, here, app: acting - here, waiting: all - acting, ok: result?.ok === true, late: !result, who: brainOf(now()) ?? who };
  } catch { return { words, all: null, ok: false }; } finally { runs.subs.delete(see); if (typeof op === "function") { if (own) x.op = op; else delete x.op; } }
}

async function memory() {
  const [vm, swap, pressure, ps] = await Promise.all([sh("/usr/bin/vm_stat", []), sh("/usr/sbin/sysctl", ["-n", "vm.swapusage"]), sh("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level"]), sh("/bin/ps", ["-axo", "rss=,comm="])]);
  const page = Number(/page size of (\d+)/.exec(vm)?.[1] ?? 16384), n = (k) => Number(new RegExp(`${k}:\\s+(\\d+)`).exec(vm)?.[1] ?? 0) * page;
  const own = ps.split("\n").filter((l) => /Jarvis/.test(l)).reduce((s, l) => s + Number(/^\s*(\d+)/.exec(l)?.[1] ?? 0) * 1024, 0);
  return { all: totalmem(), free: n("Pages free") + n("Pages inactive") + n("Pages speculative"), compressed: n("Pages occupied by compressor"), swap: Number(/used = ([\d.]+)M/.exec(swap)?.[1] ?? 0) * 1048576, pressure: { 1: "normal", 2: "high", 4: "very high" }[pressure] ?? "?", jarvis: own };
}

/** A spoken sentence made by the Mac's own voice, never played, given to the ear. */
async function hearing(voice) {
  const dir = mkdtempSync(join(tmpdir(), "check-"));
  try {
    const file = join(dir, "a.wav");
    await sh("/usr/bin/say", ["-o", file, "--data-format=LEF32@16000", "Hey Jarvis, please open my calendar and tell me what is on for tomorrow afternoon."]);
    const wav = readFileSync(file), at = wav.indexOf("data") + 8, bytes = wav.subarray(at, at + ((wav.length - at) & ~3));
    const sound = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    const hear = async () => { if (!(await voice.hearOnce(sound))) throw new Error("nothing heard"); }; // no speech model, or longer than its 3 seconds
    const first = await timed(hear), again = await often(hear, 3);
    return again === null ? null : { sound: sound.length / 16, first, again };
  } catch { return null; } finally { rmSync(dir, { recursive: true, force: true }); }
}

const sec = (ms) => (Number.isFinite(ms) ? `${(ms / 1000).toFixed(ms < 9950 ? 2 : 1)} s` : "no answer"), gb = (b) => `${(b / 1073741824).toFixed(1)} GB`;

export function reportText(r) {
  const row = (a, b) => `${a.padEnd(34)}${b}`, q = r.requests ?? [], m = (k) => sec(middle(q.map((x) => x[k] ?? NaN)));
  const than = comparison(r), and = (s, more) => (more ? `${s}   [M3: ${more}]` : s);
  return [`Jarvis, check of this Mac, ${r.at}`, "", ...than.words, ...(than.words.length ? [""] : []),
    row("Jarvis version", r.version), row("Mac", `${r.mac}, ${r.cores} cores, macOS ${r.macos}`), row("AI chosen", r.ai), row("It thinks", r.local ? "ON THIS MAC ITSELF, not in the cloud" : "in the cloud"), row("Effort", r.effort), row("On battery", r.battery ? "yes" : "no"), row("Low power mode", r.lowPower ? "ON" : "off"), row("Fn alone does (0 nothing, 1 input, 2 emoji, 3 dictation)", ` ${r.fn || "never set"}`), row("Key to talk", r.talkKey || "the usual one"), "",
    row("Memory", `${gb(r.before.all)}, free ${gb(r.before.free)} before, ${gb(r.after.free)} after`), row("Memory pressure", `${r.before.pressure} before, ${r.after.pressure} after`), row("Swapped out to the disk", `${gb(r.before.swap)} before, ${gb(r.after.swap)} after`), row("Jarvis itself uses", gb(r.after.jarvis)), row("Load", r.load.map((n) => n.toFixed(1)).join(", ")), "",
    ...Object.entries(r.internet).map(([k, v]) => and(row(`Internet, ${k}`, sec(v)), than.of(k, v))), "",
    and(row("Hearing", r.hearing ? `${sec(r.hearing.first)} the first time, then ${sec(r.hearing.again)}, for ${sec(r.hearing.sound)} of speech` : "no answer within 3 s, or no speech model on this Mac"), than.of("hearing", r.hearing?.again)),
    ...[["Reading the screen as text", "text"], ["Picture of the screen", "picture"], ["One click", "click"]].map(([name, k]) => and(row(name, sec(r.screen[k])), than.of(k, r.screen[k]))),
    row("Drawing", r.drawing ? `${Math.round(r.drawing.fps)} pictures a second, longest gap ${Math.round(r.drawing.worst)} ms` : "not measured"), "",
    ...(r.light?.length ? ["Lighter ways on this Mac", ...r.light.map((l) => `  ${l}`), ""] : []),
    `Ten requests, the middle: ${m("all")} in all, ${m("waiting")} waiting for the AI, ${m("here")} work on this Mac, ${m("app")} waiting for the app; ${q.filter((x) => x.ok).length} of ${q.length} right`,
    ...q.map((x) => and(`  ${x.words.padEnd(62)} ${sec(x.all).padStart(8)}  AI ${sec(x.waiting)}, Mac ${sec(x.here)}, app ${sec(x.app)}, by ${x.who ?? "Jarvis alone, no AI"}${x.ok ? "" : x.late ? "  STOPPED after 45 s" : "  NOT DONE"}`, than.request(x)))].join("\n") + "\n";
}

export class CheckMac {
  constructor({ rt, runs, voice, version, folder }) { Object.assign(this, { rt, runs, voice, version, folder }); this.state = { running: false, step: 0, of: 0, file: null, text: null, error: null }; }

  /** iCloud Drive when this Mac has it, so that the page reaches the other Mac by itself. */
  place() { const cloud = join(homedir(), "Library/Mobile Documents/com~apple~CloudDocs"); return this.folder ?? (existsSync(cloud) ? join(cloud, "Jarvis") : join(homedir(), "Documents", "Jarvis")); }

  begin(body = {}) {
    if (this.state.running) return this.state;
    if (this.runs.active && !this.runs.active.result) return { ...this.state, error: "busy" };
    this.abort = new AbortController();
    this.state = { running: true, step: 0, of: REQUESTS.length + 4, file: null, text: null, error: null };
    void this.work(body).catch((e) => { this.rt.log?.(`check: ${e.message}`); this.state = { ...this.state, running: false, error: e.message }; });
    return this.state;
  }
  stop() { this.abort?.abort(); this.runs.stop(); return this.state; }

  async work(body) {
    const { signal } = this.abort, x = this.rt.engine?.x ?? this.rt.executor, next = () => { if (signal.aborted) throw new Error("stopped"); this.state = { ...this.state, step: this.state.step + 1 }; };
    const [mac, macos, battery, low, before] = await Promise.all([sh("/usr/sbin/sysctl", ["-n", "hw.model"]), sh("/usr/bin/sw_vers", ["-productVersion"]), sh("/usr/bin/pmset", ["-g", "batt"]), sh("/usr/bin/pmset", ["-g"]), memory()]);
    const [fn, talkKey] = await Promise.all([["com.apple.HIToolbox", "AppleFnUsageType"], ["com.solomon.macpilot", "voiceKey"]].map(async (k) => (await sh("/usr/bin/defaults", ["read", ...k]).catch(() => "")).trim())); // the emoji panel that opens by itself
    const open = new Set((await sh("/bin/ps", ["-axo", "comm="])).split("\n").map((l) => l.split("/").pop()));
    next();
    const internet = {};
    for (const [k, url] of Object.entries(SITES)) internet[k] = await often(() => fetch(url, { method: "HEAD", signal: AbortSignal.timeout(5000) }));
    next();
    const heard = await hearing(this.voice), info = this.runs.deciderInfo();
    next();
    const requests = [], screen = { text: null, picture: null, click: null };
    for (const words of REQUESTS) {
      const app = /^Close (.+)$/.exec(words)?.[1];
      if (app && open.has(app)) { next(); continue; }
      requests.push(await ask(this.runs, words, signal, x));
      next();
      if (words === REQUESTS[3]) Object.assign(screen, await this.screen(x));
    }
    const r = { at: new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace("T", " "), version: this.version, mac, macos, cores: cpus().length, battery: /Battery Power/.test(battery), lowPower: /lowpowermode\s+1/.test(low), fn, talkKey, ai: this.model(info), local: info.delegating !== true && info.providers?.find((p) => p.name === info.provider)?.kind === "local", effort: info.claude === "ready" && /claude/i.test(this.model(info)) ? info.claude_effort : info.codex_effort,
      light: lightWays({ memory: totalmem(), most: await macFacts().then(limitFor) }), before, after: await memory(), load: loadavg(), internet, hearing: heard, screen, drawing: Number.isFinite(body.drawing?.fps) && Number.isFinite(body.drawing?.worst) ? body.drawing : null, requests };
    const text = reportText(r), dir = this.place(), file = join(dir, `Jarvis check, ${mac}, ${r.at.replace(":", ".")}.txt`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, text);
    next();
    this.state = { ...this.state, running: false, file, text };
  }

  model(info) { return info.delegating === false ? info.providers?.find((p) => p.name === info.provider)?.model ?? info.provider : info.bridges?.find((b) => b.active)?.model ?? info.claude_name ?? info.codex_name ?? "?"; }

  /** On Calculator, which the request before has opened: nothing of the user's is read or pressed. */
  async screen(x) {
    const text = await often(() => x.ax(CALC)), picture = await often(() => x.capture(CALC, false, 1200, "jpeg", 0.72));
    const n = Number(/(\d+)\D*button[^\n]*\b7\b/.exec(String(await x.ax(CALC).catch(() => "")))?.[1] ?? NaN);
    return { text, picture, click: Number.isFinite(n) ? await often(() => x.click(CALC, n)) : null };
  }
}

export async function checkRoute(req, res, check) {
  const json = (o) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (req.method === "GET") return json(check.state);
  if (req.method === "DELETE") return json(check.stop());
  let sent = "";
  for await (const c of req) sent += c;
  let body = {};
  try { body = JSON.parse(sent || "{}"); } catch { /* without the drawing */ }
  return json(check.begin(body));
}
