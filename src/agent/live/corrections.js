// "Actually, Nara instead", "no, three", "make it 3 people", "I mean Kobe": where a sentence turns round, and how it would have been said right
// straight away. "With no gaps" and "no Himeji" turn nothing round: they are a part of what is asked.
import { numbered } from "../settled.js";
import { alike, bare, wordsOf } from "./certain.js";

const NUMBER = /^(?:€|\$|£|¥)?(?:\d[\d.,:]*(?:am|pm|k|%)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)$/i;
const stops = (w) => /[,.;:!?…]["”’)]*$/.test(w ?? "");
const INSIDE = new Set("with has have had there's is are was of in say says answer or for by means".split(" ")); // "with no, …"
const AFTER_NO = new Set("wait sorry actually not i make change it's that's don't hold".split(" "));
const FIXED = [["scratch", "that"], ["never", "mind"], ["forget", "that"], ["cancel", "that"], ["not", "that"], ["i", "mean"], ["i", "meant"], ["wait"], ["sorry"]];

/** The number of words that turn the sentence round at place i, or 0. */
function turnAt(all, plain, i) {
  const w = plain[i], next = plain[i + 1], fresh = i === 0 || stops(all[i - 1]) || ["and", "but", "oh", "so", "uh", "um", "no", "wait"].includes(plain[i - 1]);
  if (i === 0 && !["no", "wait", "actually", "sorry"].includes(w) && !(w === "make" || w === "i")) return 0;
  if (w === "no") {
    if (INSIDE.has(plain[i - 1]) || !(fresh || stops(all[i]))) return 0;
    return stops(all[i]) || AFTER_NO.has(next) ? 1 : 0;
  }
  if (w === "actually") return fresh || stops(all[i]) || AFTER_NO.has(next) || next === "no" ? 1 : 0;
  if (w === "make" && next === "it") return i + 2 < all.length && (NUMBER.test(plain[i + 2]) || /^\p{Lu}/u.test(all[i + 2])) ? 2 : 0;
  const fixed = FIXED.find((f) => f.every((x, k) => plain[i + k] === x));
  if (!fixed) return 0;
  if (fixed[1] === "mean" || fixed[1] === "meant") return /^(?:that|it|what|to)$/.test(plain[i + 2] ?? "") || /^(?:what|know|do|if|when|which|than)$/.test(plain[i - 1] ?? "") ? 0 : 2;
  return fresh && (fixed.length > 1 || stops(all[i]) || /^(?:no|not|actually|i|make)$/.test(next ?? "")) ? fixed.length : 0;
}

/** "Nara instead", "Notes instead of TextEdit": only when something was said before that it stands for. */
function insteadAt(all, plain, i) {
  if (plain[i] !== "instead" || i < 2) return false;
  if (plain[i + 1] !== "of") return true;
  const old = plain.slice(i + 2, i + 5).filter(Boolean), before = plain.slice(0, Math.max(0, i - 1));
  return old.some((o) => o.length > 3 && before.some((b) => b === o || alike(b, o)));
}

/** The places in `text` where it turns round: [{ at, words }], `at` the first word that says so. */
export function turnsIn(text) {
  const all = wordsOf(numbered(text)), plain = all.map(bare), out = [];
  for (let i = 0; i < all.length; i++) {
    let n = turnAt(all, plain, i);
    if (n) { const at = i; for (i += n; i < all.length; i += n) { n = turnAt(all, plain, i) || (plain[i] === "no" ? 1 : 0); if (!n || (plain[i] === "no" && !stops(all[i]))) break; } out.push({ at, words: i - at, kind: plain[at] === "make" ? "make" : "no" }); i--; }
    else if (insteadAt(all, plain, i)) {
      let from = i - 1; while (from > 0 && !stops(all[from - 1]) && !["and", "then", "but"].includes(plain[from - 1]) && i - from < 6) from--;
      if (!out.some((t) => t.at + t.words >= from)) out.push({ at: from, words: 0, kind: "instead" });
    }
  }
  return out;
}
/** Does it turn the sentence, or the task before it, round? */
export const corrects = (text) => turnsIn(text).length > 0 || /^\W*(?:stop|don.?t|undo|go back|cancel|wrong)\b/i.test(String(text));

const NEW_PART = new Set("and then also but keep make put open write save tell show find search look give add set turn play send leave use compare copy move".split(" "));
/** The words that come in the place of others, from place i on: up to a stop, or the next thing to do. */
function newWords(all, plain, i) {
  let k = i;
  while (k < all.length && !(k > i && stops(all[k - 1])) && !NEW_PART.has(plain[k]) && k - i < 8) k++;
  return k;
}
const clean = (list) => list.join(" ").replace(/^[\s,.;:!?…]+|[\s,;:.!?…]+$/g, "");
const TAIL = /\s*,?\s*\b(?:instead|rather)\b(?:\s+of\s+(?:the\s+)?(.+))?$/i;

const COUNT = new RegExp(NUMBER.source.slice(1, -1), "i"), LAST_NAME = /^(.*\b(?:to|from|in|at|near|of)\s+)\p{Lu}.*$/u;
/** One name with the new words in it: "train to Kyoto" and "Osaka" is "train to Osaka", "hotel for two people" and "three people" is for three. */
function put(old, now) {
  if (NUMBER.test(bare(wordsOf(now)[0]))) return old.replace(new RegExp(`\\b${COUNT.source}\\b(?!.*\\b${COUNT.source}\\b)`, "i"), wordsOf(now)[0]);
  const m = LAST_NAME.exec(old);
  return m && /^\p{Lu}/u.test(now) ? m[1] + now : now;
}
/** How the list of names would be, said right: `names` as they stand, and the words of a turn -> the new names. A plain "no, X" is about the last one;
 *  "no Himeji, Nara instead" (`gone`: { at }) about the one that was just left out. */
function change(names, said, gone = null) {
  const m = TAIL.exec(said), now = clean([said.replace(TAIL, "").replace(/^(?:to|for|the)\s+/i, "")]), old = m?.[1] && clean([m[1]]);
  const hit = (o) => names.findIndex((n) => alike(n, o) || bareText(n).split(" ").some((_, i, w) => i + wordsOf(o).length <= w.length && alike(w.slice(i, i + wordsOf(o).length).join(" "), o)));
  const none = /^(?:no|not|without|drop|skip|forget|leave out)\s+(?:the\s+)?(.+)$/i.exec(now), out = none && hit(none[1]);
  if (none) { if (gone && out >= 0) gone.at = out; return out >= 0 ? names.filter((_, i) => i !== out) : names; }
  if (!now) return names;
  if (gone?.at >= 0 && m && !old) { const i = gone.at; gone.at = -1; return [...names.slice(0, i), now, ...names.slice(i)]; }
  const at = old ? hit(old) : names.length - 1;
  return at < 0 ? names : names.map((n, i) => (i !== at ? n : old && !LAST_NAME.test(n) ? now : put(n, now)));
}
const bareText = (t) => wordsOf(t).map(bare).join(" ");

/**
 * The searches of a sentence that turns round, as if it had been said right straight away. `read(text)` gives { app, items } of a text without a
 * turn (searches.js). `held`: the turn has begun and its new words are not there yet, so the last search waits.
 */
export function righted(text, read) {
  text = numbered(text);
  const all = wordsOf(text), plain = all.map(bare), turns = turnsIn(text);
  let dropped = false, { app, items } = read(turns.length ? all.slice(0, turns[0].at).join(" ") : text), held = false, more = []; const gone = { at: -1 };
  if (turns.length) items = items.map((it) => ({ ...it, closed: true }));
  turns.forEach((t, n) => {
    const from = t.at + t.words, to = newWords(all, plain, from), said = clean(all.slice(from, to)), until = turns[n + 1]?.at ?? all.length;
    const last = items.at(-1), about = last?.about ?? null;
    if (!said) { if (to >= all.length) held = true; }
    else if (last && !(NUMBER.test(bare(wordsOf(said)[0])) && !COUNT.test(last.it))) {
      const sure = to < all.length || stops(all[to - 1]), names = items.map((it) => it.it), next = change(names, said, gone);
      if (next.length > names.length) { const i = next.findIndex((x, k) => x !== names[k]); items = [...items.slice(0, i), { ...last, it: next[i], q: ask(next[i], about), from, to, words: said, closed: sure, turned: true }, ...items.slice(i)]; }
      else if (next.length < names.length) items = items.filter((it) => next.includes(it.it));
      else items = items.map((it, i) => (next[i] === names[i] ? it : { ...it, it: next[i], q: ask(next[i], it.about), from, to, words: said, closed: sure, turned: true }));
    }
    // What goes on after the new words: more names for the same list, or other things to do.
    const rest = all.slice(to, until).join(" ");
    if (rest) more.push(...read(about && /^(?:and\s+)?\p{Lu}/u.test(rest) && !NEW_PART.has(plain[/^and$/i.test(all[to]) ? to + 1 : to]) ? `find the ${about} of ${rest.replace(/^and\s+/i, "")}` : rest).items.map((it) => ({ ...it, from: it.from + to, to: it.to + to })));
  });
  // "No Himeji", said in passing: that one is left out, and nothing is broken off for it.
  for (const m of text.matchAll(/(?:^|[,.;]\s+|\bbut\s+|\band\s+)(?:no|not|without|skip|leave out|forget)\s+(?:the\s+)?(\p{Lu}[\p{L}'-]+(?:\s+\p{Lu}[\p{L}'-]+)*)/gu)) {
    const names = items.map((it) => it.it), next = change(names, `no ${m[1]}`);
    if (next.length < names.length) { items = items.filter((it) => next.includes(it.it)); dropped = true; }
  }
  return { app, items: [...items, ...more], held, turns, dropped };
}
export const ask = (it, about) => `${it.replace(/^(?:the|a|an|some)\s+/i, "")}${about ? ` ${about.toLowerCase().replace(/^the\s+/, "")}` : ""}`.replace(/\s+/g, " ").trim();
