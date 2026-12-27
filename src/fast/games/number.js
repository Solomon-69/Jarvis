// The number memory game, played by itself: read the number while it is shown, wait until it is asked for, hand it in, go on to the next level,
// until the goal is reached or a level is lost. On 27 Dec 2026 every level took a look, a wait and a press, with a question to Claude between
// them: 2.4 s of the 6 s a level took. Works with a field or with a number pad. Nothing of it is kept: no number, no score, no place.
import { Eyes } from "../eyes.js";
import { goalOf } from "./goal.js";
import { elsewhere, newStart, pageNow, pathNow } from "./gone.js";
import { another, DONE, fresh, gamePage, longer, LOST, plain, RIGHT, WRONG } from "./page.js";

const EVERY_MS = 50, SOON_MS = 25, SURE_MS = 400, THERE_MS = 600, BEGINS_MS = 6000, SHOWN_MS = 60_000, STILL_MS = 180, TOLD_MS = 7000, TYPED_MS = 900, MOST = 60, PAGE_MS = 5000, OTHERS_MS = 6000;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
class NotUnderstood extends Error {}
const handsOver = (why) => new NotUnderstood(`${why}: look at the page (observe with picture) and go on by hand from there`);

/** The number that was shown and is gone again: the one that went last, then the one seen longest, then the longest. */
export class Seen {
  constructor() { this.all = new Map(); this.newAt = 0; this.at = 0; this.hidden = 0; }
  look(numbers, at) {
    this.at = at;
    for (const d of numbers) { const s = this.all.get(d); if (s) { s.last = at; s.times++; } else { this.all.set(d, { first: at, last: at, times: 1 }); this.newAt = at; } }
    this.now = numbers;
  }
  /** `quick`: the field came at the moment the number went, so nothing more comes. Null while it still stands there, or while something new keeps coming (3, 2, 1 before it or beside it). */
  gone(quick = false) {
    const gone = [...this.all].filter(([, s]) => s.last < this.at);
    if (!gone.length) return null;
    const last = Math.max(...gone.map(([, s]) => s.last));
    const [digits, s] = gone.filter(([, g]) => g.last === last).sort((a, b) => b[1].times - a[1].times || b[0].length - a[0].length)[0];
    const longer = this.now.some((d) => d.length > digits.length);
    this.hidden = longer ? this.at - s.last : 0;
    if (longer || (!quick && this.at - Math.max(s.last, this.newAt) < STILL_MS)) return null;
    return digits;
  }
}

export async function playNumber(engine, app, step, { signal, on }) {
  const { x } = engine, goal = goalOf(step.until), eyes = new Eyes(x, app, signal);
  let right = 0, enter = 0, longest = 0;
  const so = () => (right ? `${right} number${right > 1 ? "s" : ""} right so far` : "");
  const look = async () => { eyes.check(so()); const p = gamePage(await x.ax(app)); eyes.check(so()); return p; };
  const press = async (e, name) => { eyes.check(so()); await on("click", null, null, name ?? e.text); eyes.check(so()); await x.click(app, e.n); };

  let ran = null, checked = 0;
  /** While nothing comes: is it still the page of the game? */
  const there = async () => {
    if (!ran || Date.now() - checked < THERE_MS) return;
    checked = Date.now();
    if (elsewhere(await pageNow(x, app), ran)) throw Object.assign(new Error(`the page of the game is gone, another one is there: ${so() || "no number was right"}`), { lost: true });
  };

  /** Presses what begins or goes on, and reads the number until it is asked for. */
  async function shown(page) {
    const until = Date.now() + SHOWN_MS;
    let seen = new Seen(), begins = Date.now() + (page.stale ? BEGINS_MS : 0), pressed = 0, last = "", before = page, along = false, same = new Set();
    for (let p = page; ; p = await look()) {
      const now = Date.now(), idle = p.pad || p.fields.length ? null : p.again[0];
      const way = page.anew ? p.start[0] ?? p.again[0] : right ? p.next[0] ?? p.start[0] ?? idle : p.start[0] ?? p.next[0] ?? idle; // "Continue" may belong to something else: in the beginning Start comes first
      const old = pressed || page.stale ? before.numbers : []; // what stood there before the press is no number to remember
      const first = !pressed && !page.stale, comes = !!way && (p.next.includes(way) ? !before.next.length : pressed > 0 && way.text !== last && now > begins - 1200);
      seen.look(p.numbers.filter((d) => !old.includes(d) || seen.all.has(d)), now);
      const asks = p.pad || p.fields.length; along ||= !!asks && seen.now.length > 0;
      const digits = seen.gone(!!asks && !along);
      if (digits && asks) return { digits, page: p };
      // The number to remember can be the very one that stood there before ("Wrong! The number was 7", and 7 comes again): it was there after the pressed button had
      // gone, and is away now that the answer is asked for. What stands there all the time stays there then too.
      if (pressed && !asks && ![...p.start, ...p.next, ...p.again].some((e) => e.text === last)) for (const d of p.numbers) if (old.includes(d)) same.add(d);
      if (asks && !seen.all.size) { const came = [...same].filter((d) => !p.numbers.includes(d)); if (came.length === 1) return { digits: came[0], page: p }; }
      if (way && (first || (!seen.all.size && !same.size && (comes || now >= begins)))) {
        if (++pressed > 4) throw handsOver(`"${way.text}" was pressed and no number was shown`);
        before = p; last = way.text; await press(way); begins = Date.now() + 1500; seen = new Seen(); same = new Set();
        await pause(EVERY_MS); continue;
      }
      const asked = pressed && asks && !before.pad && !before.fields.length; // it asks already, and nothing was read
      if (!seen.all.size && now > begins + (asked ? 0 : BEGINS_MS)) throw handsOver(asks ? "a number is asked for, and none could be read in the words of the page" : "no number was shown, and nothing there says start");
      if (digits && now - seen.all.get(digits).last > BEGINS_MS) throw handsOver("the number is gone, and there is neither a field nor a number pad for it");
      if (!seen.all.size) await there();
      if (now > until || (asks && seen.hidden > OTHERS_MS)) throw handsOver("it is not certain which of the numbers there was to be remembered");
      await pause(seen.all.size ? SOON_MS : EVERY_MS);
    }
  }

  async function type(digits, page) {
    const field = (p) => (p.fields.length > 1 ? p.fields.find((e) => /number|answer|digit|guess|nombre|número|zahl/i.test(`${e.name} ${e.help} ${e.id}`)) : p.fields[0]), f = field(page);
    if (!f) throw handsOver("there are several fields, and none of them says that it is for the number");
    await press(f, "the answer field");
    for (let n = 1; ; n++) {
      if (n > 1 || f.value) await x.key(app, "cmd+a");
      await on("type", null, null, "the number"); eyes.check(so());
      await engine.typeText(app, digits, signal);
      let now = "";
      for (const end = Date.now() + TYPED_MS; Date.now() < end; await pause(SOON_MS)) {
        const p = await look();
        now = field(p)?.value ?? "";
        if (now.replace(/\D/g, "") === digits) return p;
      }
      if (n > 1) throw handsOver(now ? "the field shows something else than what was typed" : "the field took no typing");
    }
  }

  /** Hands the number in. True for a pad whose button had no name and only deleted a digit: then the next one is tried. */
  async function enterIt(digits, page) {
    const byPad = !!page.pad;
    if (byPad) for (const d of digits) await press({ n: page.pad[d] }, `the number pad`);
    const p = byPad ? await look() : await type(digits, page);
    const place = p.rows.findIndex((e) => (byPad ? e.n === p.pad?.["1"] : p.fields.includes(e))), submit = p.submit.find((e) => p.rows.indexOf(e) > place) ?? p.submit[0]; // a page has other forms too
    if (submit) return void await press(submit);
    if (!byPad) { await on("key", null, null, "Return"); return void await x.key(app, "Return"); }
    // What stands beside the digits without a name: mostly the last one hands in. One that takes a digit away was the other one.
    for (const list = p.unnamed.toReversed(); enter < list.length; enter++) {
      await press(list[enter], "the button beside the digits");
      for (const end = Date.now() + TYPED_MS; Date.now() < end; await pause(EVERY_MS)) {
        const q = await look();
        if (!q.pad || q.numbers.length === 0 || q.next.length || fresh(q, p).some((t) => LOST.test(t) || RIGHT.test(t))) return;
        if (q.numbers.includes(digits.slice(0, -1)) && !q.numbers.includes(digits)) { await press({ n: q.pad[digits.at(-1)] }, "the number pad"); break; }
      }
    }
    enter = 0;
    await on("key", null, null, "Return"); await x.key(app, "Return");
  }

  /** What the page says to it: right, or lost. Only what was not there before counts, a page also explains its rules. Many say nothing: the next number, a
   * higher level or a longer answer means right, the start button lost. */
  async function told(ask, level, digits) {
    let start = 0, came = 0;
    for (const end = Date.now() + TOLD_MS; ; await pause(EVERY_MS)) {
      const p = await look(), now = Date.now(), news = fresh(p, ask), next = another(p, ask, digits), on = { page: { ...p, numbers: p.numbers.filter((d) => d !== next) }, auto: true }, up = (p.counters.level ?? 0) > (level ?? Infinity) || (p.counters.score ?? 0) > (ask.counters.score ?? Infinity);
      if (news.some((t) => t.length < 60 && DONE.test(t)) && !news.some((t) => WRONG.test(t))) return { page: p, done: true };
      if (news.some((t) => t.length < 60 && LOST.test(t))) return { lost: true, page: p };
      if (p.next.some((e) => !ask.texts.has(plain(e.text)))) return { page: { ...p, next: p.next.filter((e) => !ask.texts.has(plain(e.text))) } };
      if (up || news.some((t) => t.length < 40 && RIGHT.test(t)) || longer(p, ask)) return on;
      start = newStart(p, ask) ? start || now : 0; came = next && !start ? came || now : 0;
      if (came && (next.length > digits.length || now - came > SURE_MS)) return on; // one as long as the last may also be the answer, shown again
      if (start && now - start > SURE_MS) return { lost: true, page: p };
      await there();
      if (Date.now() > end) throw handsOver("the number was handed in, and the page does not say whether it was right");
    }
  }

  const tale = (level) => `${right} number${right === 1 ? "" : "s"} right, the last one ${longest} digits long${level !== null ? `; level ${level} passed` : right ? "; the page shows no level" : ""}`;
  let page = await look(), level = null;
  for (const end = Date.now() + PAGE_MS; !page.start.length && !page.again.length && !page.next.length && !page.numbers.length && !page.pad && !page.fields.length && Date.now() < end; page = await look()) await pause(100); // it is still loading
  const missed = !page.numbers.length && (page.pad || page.fields.length) && !page.start.length && !page.next.length && !page.again.length; // it asks for a number that was shown before
  if ((step.again && !page.start.length) || missed) { // from the beginning, also when the game waits for the next level
    if (!page.again.length) { await on("key", null, null, "Reload"); await x.key(app, "cmd+r"); }
    else await press(page.again[0]);
    for (const end = Date.now() + PAGE_MS; !(page = await look()).start.length && !page.numbers.length && Date.now() < end; ) await pause(100);
    page.anew = true;
  }
  for (let n = 1; n <= MOST; n++) {
    const s = await shown(page), at = s.page.counters.level;
    ran = { ...s.page, path: ran?.path ?? (await pathNow(x, app)) };
    await enterIt(s.digits, s.page);
    const r = await told(s.page, at, s.digits);
    const here = at ?? (right || r.lost ? null : r.page.counters.level) ?? r.page.counters.level;
    if (r.lost) {
      const text = `lost${here !== null ? ` at level ${here}` : ""}: ${right ? tale(level) : "no number was right"}`;
      if (goal) throw Object.assign(new Error(text), { lost: true });
      return text;
    }
    right++; longest = s.digits.length; level = at ?? r.page.counters.level;
    const got = { level: level ?? right, row: longest, round: right, score: r.page.counters.score ?? (goal?.of === "score" ? await score(r.page) : 0) }[goal?.of ?? "round"];
    if (goal && got >= goal.n) return tale(level);
    if (r.done) { if (!goal) return tale(level); throw new Error(`the game has no more levels: ${tale(level)}`); }
    page = { ...r.page, stale: !!r.auto && !r.page.next.length };
  }
  return tale(level);

  async function score(p) {
    for (const end = Date.now() + 800; Date.now() < end; await pause(EVERY_MS)) { const now = (await look()).counters.score; if (now !== null) return now; }
    throw handsOver(`the page shows no score${p.counters.level !== null ? ', only a level: say until "level 8"' : ""}`);
  }
}
