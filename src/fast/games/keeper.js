// Beside a pattern game that is played by itself: reads the level and the score on the page while the next pattern is watched for, and ends the
// watching once the goal is reached or the game is lost. Until 27 Dec 2026 watch only knew a number of rounds: a game was played past the
// goal, or watched for 6 s after it was lost. Without a goal it only looks that the game is still there.
import { sayGoal } from "./goal.js";
import { gone, pageNow } from "./gone.js";
import { fresh, LOST } from "./page.js";

const EVERY_MS = 300, LATER_MS = 900, SOON = 4;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

export class Keeper {
  constructor(x, app, goal) { Object.assign(this, { x, app, goal, first: null, ran: null, counters: null, before: null, rounds: 0, why: null }); }
  read() { return pageNow(this.x, this.app); }
  async begin() { this.first = this.ran = await this.read(); this.counters = this.before = this.first.counters; }

  /** While the first row is shown: what stands on the page once the game runs is no news either ("one mistake and it is over"). */
  async during(watching) {
    const reading = pause(EVERY_MS).then(() => this.read()).then((p) => { for (const t of p.texts) this.first.texts.add(t); this.counters = p.counters; this.ran = p; }).catch(() => {});
    const r = await watching;
    await reading;
    if (this.ran.start.length || this.ran.again.length) this.ran = await this.read().catch(() => this.ran); // the page was slow to put its start button away
    return r;
  }

  /** After a row of `k` was answered: "met", "lost" (also when the game is not there any more), or null while the page says nothing. `more`: the next row, which only comes after a right one. */
  verdict(page, k, more = 0) {
    const now = page.counters, word = fresh(page, this.first).some((t) => t.length < 60 && LOST.test(t));
    this.why = word ? null : gone(page, this.ran);
    if (!this.why || Object.values(now).some((c) => c !== null)) this.counters = now; // a start page has forgotten how far it was
    return word ? "lost" : this.goal && this.reached(now, k, this.why ? 0 : more) ? "met" : this.why ? "lost" : null;
  }
  reached(now, k, more) {
    const { of, n } = this.goal, was = this.before;
    const counted = ["level", "score"].some((c) => now[c] !== null && now[c] > (was[c] ?? Infinity)), right = counted || more > k;
    if (of === "score") return now.score !== null && now.score >= n;
    if (of === "level" && now.level !== null) return now.level > n || (right && now.level === n && (was.level ?? n) === n && k >= n);
    return right && (of === "round" ? this.rounds : k) >= n;
  }

  /** Reads while `watching` goes on. {over: "met" | "lost", page} as soon as the page says so, else {r}: what lit up next. */
  async beside(watching, k) {
    let ended = false, over = null, failed = null;
    this.before = this.counters; this.rounds++;
    const reading = (async () => {
      for (let i = 0; !ended; i++) {
        await pause(i < SOON ? EVERY_MS : LATER_MS);
        if (ended) return;
        try { over = this.verdict(await this.read(), k); } catch (e) { failed = e; continue; } // one look that failed: the next one tells
        if (over) { await this.x.watchStop?.(this.app)?.catch?.(() => {}); return; }
      }
    })();
    let r;
    try { r = await watching; } finally { ended = true; }
    await reading;
    if (!over) { const page = await this.read().catch((e) => { if (this.goal) throw e; return null; }); over = page && this.verdict(page, k, r.spots?.length ?? 0); if (!over && this.goal?.of === "score" && page.counters.score === null && this.rounds > 1) throw new Error('the page shows no score that can be read: say until "row 8" (the length of the row) or "round 8"'); }
    if (!over && failed && this.goal && !this.counters) throw failed;
    return over ? { over } : { r };
  }

  /** The page still has its start button: a game has not begun, or keeps that button all the time. */
  waits() { const b = this.ran.start[0] ?? this.ran.again[0]; return b ? `the page shows “${b.text}”` : null; }
  shows() { const c = this.counters, s = [c.level !== null && `level ${c.level}`, c.score !== null && `score ${c.score}`].filter(Boolean); return s.length ? `the page shows ${s.join(", ")}` : "the page shows no level and no score"; }
  met(k) { return `reached ${sayGoal(this.goal)}: the last row right was ${k} long; ${this.shows()}`; }
  lost(k) { return Object.assign(new Error(!this.goal || this.why ? `the game is over${this.why ? `, ${this.why}` : ""}: ${this.rounds} round${this.rounds > 1 ? "s" : ""} answered, the last row ${k} long; ${this.shows()}` : `lost before ${sayGoal(this.goal)}: the page did not take the row of ${k} as right; ${this.shows()}`), { lost: true }); }
}
