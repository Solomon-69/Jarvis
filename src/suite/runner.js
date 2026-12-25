// The typed test mode: every phrase of a test list goes into Jarvis as if it had been said, is timed, and is then checked by a second look
// that did not do the work. "Jarvis, test everything in "Mac test list.md" in Documents/Jarvis Test." starts it (list.js); "stop" or a new
// request ends it, with what was done so far on disk, and "continue the tests in …" goes on from there.
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { helper, toClipboard } from "../agent/native-tools/mac.js";
import { setSubject } from "../agent/subject.js";
import { readList, readRecipe, recipesIn, suiteAsked } from "./list.js";
import { Results, median, summary } from "./report.js";
import { makeFiles } from "./setup.js";
import { closeLeft, putBackLater, putInPlace, setScene } from "./stage.js";

const TEST_MS = 75_000, CHECK_MS = 45_000, PAINT_MS = 420_000, SLOWEST = 20, ROUNDS = 4, BETTER = 0.95, FULL = 0.95;
const ONCE = /\b(?:send|reply|text|email|call|facetime|delete|bin|trash|rename|new|add|make|create|eject|force|quit|restart|log ?out|move)\b/i; // twice is not the same
const NEEDS = /password|touch id|permission|not allowed|may not control|does not let|sign(?:ed)? in|log(?:ged)? in|grant|settings ›/i;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

export const CHECK = (t, answer, did = []) => `Check only: change nothing, press nothing that changes something. A moment ago Jarvis was asked "${t.say}" and answered "${String(answer).slice(0, 300)}". The test passes when: ${t.passes}. ` +
  `Look at the real thing yourself (the window, the file, the setting; own with topic mac, for example do: windows, or mac_files answers much without the screen). ${did.length ? `Its tools read back on the way: ${did.join(" | ").slice(0, 900)}. That is proof for a step that is over (first on, then off), and for what closes by itself as soon as anything else is looked at (the view with all apps, Mission Control, a menu, the emoji picker, a preview panel, the screen saver): when a tool saw that on the screen, it PASSES. A read-back that names where it was read just now (macOS's own list, the file, Control Center, "desktop 2 of 3 is on the screen") counts as seen too. A bare "done" does not. ` : ""}What Jarvis said is no proof, except when the test is about the answer itself: then see whether it is true. ` +
  "Reply with done: true and a text that begins with PASS (you saw it), FAIL (it is not so) or UNSURE (it cannot be seen; a window whose controls you can read is open, picture or not), then the reason in at most 15 words. Never PASS on a guess.";

export class SuiteRun {
  constructor(runs, ask, instruction) {
    Object.assign(this, { runs, ask, instruction, id: randomUUID(), threadId: null, said: [instruction], suite: true, result: null, halted: "", needs: [], rounds: [], paintings: [], started: Date.now() });
    this.closed = new Promise((ok) => (this.settle = ok));
  }
  emit(e) { this.runs.publish({ ...e, run_id: this.id, t: Date.now() }); }
  steer() { /* what is said to the run goes to the test in progress (RunManager.said) */ }
  release() {}
  stop(why = "You stopped it.") { if (this.result || this.halted) return; this.halted = why; this.child?.stop?.(); }

  /** One request, from the words to its last word: {ok, text, ms, method}. `agent`: past the direct commands and saved routines. */
  async say(words, { agent = false, tried, limit = TEST_MS, thread = "same", rules = true } = {}) {
    const t0 = Date.now(), b = rules ? this.before : null;
    const suite = [b ? `The user's request just before this one was "${b.say}", and it was done: "${b.text}". "It", "that" and "this" mean that thing, or what is in front.` : "", rules ? this.ask.rules : ""].filter(Boolean).join(" ");
    const context = { ...(suite && { suite }), ...(tried && { tried }) };
    const did = [];
    let off, child;
    const end = new Promise((ok) => {
      off = this.runs.subscribe((e) => {
        if (e.type === "tool" && e.note && child && e.run_id === child.id) did.push(String(e.note).split("\n")[0].slice(0, 160));
        if (e.type === "final" && child && e.run_id === child.id) ok(e); }, this.runs.seq);
      child = agent ? this.runs.delegate(words, { context, thread }) : this.runs.start(words, { context, thread, suite: true });
      if (child.result) ok({ ok: child.result.ok, text: child.result.text });
    });
    this.child = child;
    let clock;
    const e = await Promise.race([end, new Promise((ok) => { clock = setTimeout(() => ok(null), limit); })]);
    clearTimeout(clock);
    off();
    const now = this.runs.runs.get(child.id) ?? child, ms = Date.now() - t0;
    if (!e) { now.stop?.(); return { ok: false, text: `not finished after ${limit / 1000} seconds`, ms, method: "Claude" }; }
    const method = now.instant ? "direct" : now.replayed ? "saved routine" : now.stats ? `Claude, ${now.stats.tool_calls} step${now.stats.tool_calls === 1 ? "" : "s"}` : "direct";
    return { ok: !!e.ok, text: String(e.text ?? ""), ms, method, did };
  }

  async check(t, answer, did) {
    const r = await this.say(CHECK(t, answer, did), { agent: true, limit: CHECK_MS, rules: false });
    const pass = /^\W*PASS\b/i.test(r.text), unsure = /^\W*UNSURE\b/i.test(r.text);
    return { pass, unsure, note: r.text.replace(/^\W*(?:PASS|FAIL|UNSURE)\W*/i, unsure ? "not proven: " : "").slice(0, 200) || (pass ? "" : "the check gave no answer") };
  }

  async one(t, { round = 0 } = {}) {
    setSubject({ folder: this.ask.dir });
    if (/^stop$/i.test(t.say)) return this.stopTest(t);
    const picture = /\bpaint\b.*\brecipe\b/i.test(t.say) && this.recipes?.find((p) => p.title.toLowerCase().split(/\W+/).some((w) => w.length > 4 && t.say.toLowerCase().includes(w)));
    if (picture) { const r = await this.paintOne(picture); return { ...t, pass: r.ok, ms: r.ms, method: r.method, note: r.ok ? "the picture is in the folder" : r.text.slice(0, 200), round }; }
    try { const made = await setScene(t, this.ask.dir, (w) => this.say(w, { limit: 20_000, rules: false })); if (made?.before) this.before = made.before; } catch (e) { return { ...t, pass: null, ms: 0, method: "", note: `not run: ${e.message}`, round }; }
    const putBack = await putBackLater(t, (words) => this.say(words, { limit: 15_000 }), { op: (name, args) => helper(this.runs.rt)(name, args) });
    let tried = "", r, c;
    for (let i = 0; i < (round ? 1 : 3) && !this.halted; i++) {
      r = await this.say(t.say, i ? { agent: true, tried } : { thread: "same" });
      if (this.halted) { await putBack().catch(() => {}); return null; }
      c = r.ok || !/^not finished/.test(r.text) ? await this.check(t, r.text, r.did) : { pass: false, note: r.text };
      if (NEEDS.test(`${r.text} ${c.pass ? "" : c.note}`)) { this.needs.push(`${t.id} ${t.test}: ${(c.pass ? r.text : c.note || r.text).slice(0, 180)}`); if (!c.pass) break; }
      if (c.pass || c.unsure) break; // doing it again would show no more
      tried = `${r.text.slice(0, 120)} (${c.note.slice(0, 120)})`;
    }
    await putBack().catch((e) => this.runs.rt.log?.(`tests: not put back: ${e.message}`));
    if (r) this.before = { say: t.say, text: r.text.slice(0, 160) };
    return r ? { ...t, pass: c.pass, ms: r.ms, method: r.method, note: c.note, round } : null;
  }

  /** "Stop" needs something to stop: a long piece of writing is begun, and has to end at once. */
  async stopTest(t) {
    const run = this.runs.delegate("In TextEdit, write the numbers from 1 to 400 in a new document, one on each line.", { thread: "new" });
    this.child = run;
    await pause(2500);
    const t0 = Date.now();
    run.stop();
    const steps = run.stats.tool_calls;
    await pause(1200);
    const still = run.stats.tool_calls !== steps || !run.result;
    return { ...t, pass: !still, ms: still ? 1200 : Math.max(1, run.result.ms - (t0 - run.stats.started)), method: "direct", note: still ? "it went on after stop" : "" };
  }

  full() {
    const p = this.runs.deciderInfo?.()?.plan, n = Math.max(p?.hours ?? 0, p?.week ?? 0);
    if (n < FULL) return false;
    this.halted = `It paused itself: ${Math.round(n * 100)} percent of the Claude plan is used. Say "continue the tests" later.`;
    return true;
  }

  async rounds_(rows) {
    let set = rows.filter((r) => r.pass && !r.last && !ONCE.test(r.say) && r.method !== "direct").sort((a, b) => b.ms - a.ms).slice(0, SLOWEST);
    for (let i = 1; i <= ROUNDS && set.length && !this.halted && !this.full(); i++) {
      const before = median(set.map((r) => r.ms)), next = [];
      for (const r of set) {
        if (this.halted) break;
        this.emit({ type: "status", state: "acting", message: `Speed round ${i}: ${r.id} ${r.test}` });
        const again = await this.one(r, { round: i });
        if (again) { this.results.add(again); next.push(again.pass && again.ms < r.ms ? { ...r, ms: again.ms } : r); }
      }
      if (!next.length) break;
      const after = median(next.map((r) => r.ms));
      this.rounds.push({ n: next.length, before, after });
      if (after > before * BETTER) break;
      set = next;
    }
  }

  async paint() {
    if (!/\brecipes?\b/i.test(this.ask.rules)) return; // painted only when the words under the first line ask for it
    for (const p of this.recipes) {
      if (this.halted || this.full()) return;
      this.emit({ type: "status", state: "acting", message: `Painting ${p.title}` });
      await this.paintOne(p);
    }
  }

  async paintOne(p) {
    const name = `Jarvis Test ${p.title}.png`, file = join(this.ask.dir, name), r = readRecipe(p);
    if (r.code) await toClipboard(r.code);
    const out = await this.say(`Paint the picture of this recipe, then save the finished picture as ${file}. Positions are percentages of the canvas.${r.code ? " Its code is on the clipboard already: paste it, never type it." : ""}\n\n${r.how}\n\n${r.text}`, { agent: true, limit: PAINT_MS, thread: "new" });
    this.paintings.push({ title: p.title, ok: existsSync(file), note: out.text.slice(0, 160) });
    return { ...out, ok: existsSync(file) };
  }

  /** What the run put in the folder goes to the bin; the results, the pictures and what was there before stay. */
  async tidy(before) {
    const keep = new Set([...before, "results.csv", "summary.md", ...this.paintings.map((p) => `Jarvis Test ${p.title}.png`)]);
    const mine = readdirSync(this.ask.dir).filter((n) => !n.startsWith(".") && !keep.has(n));
    for (const n of mine) await helper(this.runs.rt)("trash", { path: join(this.ask.dir, n) }).catch((e) => this.runs.rt.log?.(`tests: ${n} stays: ${e.message}`));
    await this.say('Clean up after the test run: delete the notes, reminders, reminder lists, calendar events, contacts, albums, playlists and boards whose name begins with "Jarvis Test", and nothing else. Close windows of test documents without saving.', { agent: true, limit: 180_000, thread: "new" });
  }

  report() { writeFileSync(join(this.ask.dir, "summary.md"), summary({ rows: this.results.rows, rounds: this.rounds, needs: this.needs, paintings: this.paintings, stopped: this.halted, started: this.started })); }

  async work() {
    const before = readdirSync(this.ask.dir);
    this.results = new Results(this.ask.dir, { goOn: this.ask.goOn });
    this.emit({ type: "status", state: "acting", message: "Making the test files" });
    const made = await makeFiles(this.ask.dir);
    for (const m of made.missing) this.needs.push(`${m.file} could not be made: ${m.why}`);
    this.recipes = recipesIn(this.ask);
    const keep = readdirSync(this.ask.dir);
    if (this.ask.goOn) this.results.recall(readList(this.ask));
    const tests = readList(this.ask).filter((t) => !this.results.done.has(t.id)), first = tests.filter((t) => !t.last);
    let cat = "";
    for (const [i, t] of first.entries()) {
      if (this.halted || this.full()) break;
      if (t.cat !== cat) { cat = t.cat; this.runs.threads?.pick?.("new"); }
      this.emit({ type: "status", state: "acting", message: `Test ${i + 1} of ${first.length}: ${t.id} ${t.test}` });
      try { const r = await this.one(t); if (r) this.results.add(r); } catch (e) { this.results.add({ ...t, pass: false, ms: 0, method: "", note: e.message }); }
      putInPlace(this.ask.dir, keep);
      if (i % 10 === 9) this.report();
    }
    await closeLeft({ op: (name, args) => helper(this.runs.rt)(name, args) });
    if (!this.ask.ids) { await this.rounds_(this.results.rows.filter((r) => !r.round)); await this.paint(); }
    this.report();
    if (!this.halted && !this.ask.ids && /\bclean ?up\b/i.test(this.ask.rules)) await this.tidy(before);
    for (const t of this.halted ? [] : tests.filter((x) => x.last)) { // the screen goes dark now: the report is on disk already
      const r = await this.say(t.say);
      this.results.add({ ...t, pass: r.ok ? true : false, ms: r.ms, method: r.method, note: "the command was accepted; the screen itself cannot be looked at" });
    }
    this.report();
  }

  finish(ok, text) {
    this.result = { ok, text };
    this.runs.suite = null;
    this.emit({ type: "final", ok, text });
    this.emit({ type: "status", state: ok ? "done" : "error" });
    this.settle(this.result);
  }

  async start() {
    try {
      if (!this.ask.dir) return this.finish(false, `There is no "${this.ask.file}" in that folder.`);
      await this.work();
      const rows = [...new Map(this.results.rows.filter((r) => !r.round).map((r) => [r.id, r])).values()], p = rows.filter((r) => r.pass).length;
      this.finish(true, `${p} of ${rows.length} tests passed.${this.halted ? ` ${this.halted}` : ""} The results and the summary are in the ${this.ask.dir.split("/").pop()} folder.${this.needs.length ? ` ${new Set(this.needs).size} things need you: they are in the summary.` : ""}`);
    } catch (e) { this.finish(false, `The test run stopped: ${e.message}`); }
  }
}

/** Starts a test run when the words ask for one, else null. */
export function startSuite(runs, instruction) {
  const ask = suiteAsked(instruction);
  if (!ask) return null;
  const prev = runs.active;
  if (prev && !prev.result) prev.stop();
  const run = new SuiteRun(runs, ask, instruction);
  runs.suite = run;
  runs.runs.set(run.id, run);
  setTimeout(() => run.start(), 60); // the app is told the id first
  return run;
}
