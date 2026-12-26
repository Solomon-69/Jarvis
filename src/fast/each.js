// One thing after another is shown in the same place, and each belongs somewhere: words seen before or not, cards for two piles, a row of
// questions with the same two answers. What is there is read, what belongs to it is pressed, the next one is awaited; nobody is asked in between.
import { Eyes } from "./eyes.js";
const MOST = 500, NEXT_MS = 700, EMPTY = 3, SAME = 4, REMEMBER_MS = 90_000;
const known = new Map(); // app → {seen, at}: a second call shortly after the first goes on where that one ended
// What cannot be taken back is never pressed again and again by a rule: that is decided one by one.
const NO_WAY_BACK = /\b(?:send|post|submit|publish|share|reply|delete|remove|buy|pay|order|book|confirm|erase|empty|unsubscribe|move to (?:trash|bin)|envoyer|publier|supprimer|acheter|payer|enviar|eliminar|senden|löschen|kaufen)\b/i;
const plain = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

/** Which rule fits the text: words first ("red|blue"), then seen or new, then else. Null when none does. */
export function ruleFor(text, seen, rules) {
  const t = ` ${plain(text)} `;
  for (const k of Object.keys(rules)) if (!/^(?:seen|new|else)$/.test(k) && k.split("|").some((w) => plain(w) && t.includes(` ${plain(w)} `))) return k;
  const old = seen.has(plain(text)) ? "seen" : "new";
  return old in rules ? old : "else" in rules ? "else" : null;
}

/** {each: [x, y, width, height], press: {seen: "SEEN", new: "NEW"}, times: 100}. */
export async function each(x, app, step, { signal, target, on }) {
  if (typeof x.watch !== "function") throw new Error("each is not available here: look and press one by one");
  const area = step.each, rules = step.press;
  if (!Array.isArray(area) || area.length !== 4 || !area.every(Number.isFinite)) throw new Error("each needs an area of the last picture where the words are shown: [x, y, width, height]");
  if (!rules || typeof rules !== "object" || Array.isArray(rules) || !Object.keys(rules).length) throw new Error('each needs what to press for what is shown, for example press: {"seen": "SEEN", "new": "NEW"} or {"red|pink": [300, 500], "else": "Next"}');
  const risky = Object.values(rules).find((v) => typeof v === "string" && NO_WAY_BACK.test(v));
  if (risky) throw new Error(`"${risky}" is not pressed by a rule: decide it one by one`);
  const old = known.get(app), seen = old && Date.now() - old.at < REMEMBER_MS ? old.seen : new Set();
  const times = Math.min(Math.max(1, Number(step.times) || 100), MOST), places = new Map(), count = {}, eyes = new Eyes(x, app, signal);
  let empty = 0, same = 0, n = 0, last = "";
  const report = (why) => `${n} done (${Object.entries(count).map(([k, v]) => `${k}: ${v}`).join(", ") || "none"})${why ? `; ${why}` : ""}`;
  while (n < times) {
    const r = await eyes.look({ area, read: n || empty ? "next" : "now", waitMs: NEXT_MS }, report());
    if (!plain(r.text)) { if (++empty >= EMPTY) return report("nothing to read there any more: look"); continue; }
    empty = 0;
    // Still what was answered already: a slow page, or a press that did not arrive. Pressing again could answer it twice.
    if (n && !r.changed) { if (++same >= SAME) return report(`"${last.slice(0, 60)}" is still there after the last press: look whether it is the next one or the press did nothing`); continue; }
    same = 0;
    const rule = ruleFor(r.text, seen, rules);
    if (!rule) return report(`no rule for "${r.text.slice(0, 80)}"`);
    let at = places.get(rule);
    if (at === undefined) {
      try { at = point(rules[rule]) ? rules[rule] : await target(rules[rule]); } catch (e) { return report(`"${rules[rule]}" cannot be found: ${e.message}`); }
      const what = (await x.probe?.(app, at).catch(() => null))?.labels?.find((l) => NO_WAY_BACK.test(l)); // a place can be such a button too
      if (what) return report(`"${String(what).slice(0, 40)}" is not pressed by a rule: decide it one by one`);
      places.set(rule, at);
    }
    seen.add(plain(r.text)); last = r.text; known.set(app, { seen, at: Date.now() });
    try { await eyes.press(at, on, rules[rule], report()); } catch (e) { eyes.check(report()); return report(`then "${rules[rule]}" was not there any more, at "${last.slice(0, 60)}": look`); }
    count[rule] = (count[rule] ?? 0) + 1; n++;
  }
  return report(`the last one was "${last.slice(0, 60)}"`);
}
