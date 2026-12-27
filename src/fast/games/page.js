// The page of a small game, read by what its parts are and never by where they stand: numbers that stand alone, ten buttons with the ten digits,
// the field for an answer, the buttons that begin, answer and go on, the level and the score. The same for every site.
import { readLine } from "../slim.js";

export const plain = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, " ").trim();
const ALONE = /^\d(?:[\d \u00a0\u202f,]*\d)?$/, PRESSED = /button|link/, FIELD = /field|text entry area|combo box/;
const LABEL = /\b(?:level|score|best|record|time|seconds?|lives|round|streak|accuracy|average|points?|answers?|attempts?|strikes?|digits|niveau|nivel|temps|vies|meilleur)\b/;
const OF_ANOTHER = /\b(?:best|high|highest|record|max|maximum|top|average|last|previous|total|meilleur|mejor)\b/;
const GAME = "(?:the|a|an|new|again|now|game|test|challenge|round|number|memory|sequence|simon|pattern|level|1|one|first|over|le|la|un|une|jeu|partie|el|juego)";
const START = new RegExp(`^(?:start|begin|play|go|ready|commencer|démarrer|jouer|empezar|comenzar|jugar|starten|spielen)(?: ${GAME})*$`), AGAIN = new RegExp(`^(?:try again|again|restart|retry|replay|new game|play again|rejouer|recommencer|réessayer|otra vez|reintentar|nochmal)(?: ${GAME})*$`);
const NEXT = /^(?:next(?: (?:level|round|number|one|stage))?|continue|go on|keep going|niveau suivant|suivant|continuer|siguiente(?: nivel)?|weiter|nächstes level)$/;
const SUBMIT = /^(?:submit|enter|ok|okay|check|done|confirm|answer|guess|send|submit (?:answer|number|guess)|check answer|valider|vérifier|envoyer|comprobar|enviar|prüfen|bestätigen)$/, SUBMIT_SIGN = /^[\s]*(?:✓|✔|✅|↵|⏎|➜|→|▶)/u;
const DELETE = /^(?:del|delete|clear|backspace|back|undo|c|ac|x|effacer|borrar|löschen)$/, DELETE_SIGN = /⌫|⌦|←|✕|✗|×/u;
export const LOST = /\b(?:wrong|incorrect|game over|you lost|try again|play again|mistake|failed|perdu|faux|raté|incorrecto|has perdido|falsch|verloren)\b/;
export const RIGHT = /^(?:correct|right|well done|good job|great|perfect|nice|bravo|exact|passed|juste|correcto|richtig)\b/;

/** Nothing comes any more, and all of it was right. */
export const DONE = /\b(?:all (?:of )?(?:the )?(?:\d+ |\p{L}+ )?(?:levels|rounds|numbers|stages)|you (?:won|win|did it|made it)|congratulations|félicitations|tous les niveaux|todos los niveles)\b/u, WRONG = /\b(?:wrong|incorrect|game over|lost|perdu|faux|incorrecto|falsch)\b/;
const LENGTH = /\b(\d{1,2}) (?:digits?|chiffres?|ziffern?|cifras?)\b/;
/** Does the page ask for a longer answer than `before`: more boxes, or "4 digits" where "3 digits" stood? */
export const longer = (p, before) => (before.fields.length > 1 && p.fields.length > before.fields.length) || fresh(p, before).some((t) => { const n = LENGTH.exec(t)?.[1]; return n && [...before.texts].some((o) => Number(LENGTH.exec(o)?.[1]) < Number(n) && o.replace(LENGTH, "") === t.replace(LENGTH, "")); });
/** A new number to remember, or undefined: no shorter than the last one, not one that only counts on ("480 visitors", then 481), and the answer is gone from its field. */
export const another = (p, before, digits) => (p.fields.some((e) => e.value) ? undefined : p.numbers.find((d) => d !== digits && d.length >= digits.length && !before.numbers.includes(d) && !before.numbers.some((o) => o.length === d.length && !p.numbers.includes(o))));

/** A number that belongs to a word: "Level: 3", "Level" and then "3", never the best one or the last one. */
function counter(texts, word) {
  const inOne = new RegExp(`\\b(?:${word})\\s*[:#-]?\\s*(\\d{1,4})\\b`, "i"), alone = new RegExp(`^(?:your |current )?(?:${word})$`);
  for (const [i, t] of texts.entries()) {
    const p = plain(t);
    if (t.length > 32 || OF_ANOTHER.test(p)) continue;
    const m = inOne.exec(t);
    if (m) return Number(m[1]);
    if (alone.test(p) && ALONE.test(texts[i + 1] ?? "")) return Number(texts[i + 1].replace(/\D/g, ""));
  }
  return null;
}

/** Numbers that stand alone and belong to no word. Digits that each have a box of their own are one number. */
function numbersOf(rows) {
  const one = [];
  for (const [i, r] of rows.entries()) {
    if (PRESSED.test(r.role) || FIELD.test(r.role) || !ALONE.test(r.text)) continue;
    const digits = r.text.replace(/\D/g, ""), child = rows[i + 1];
    if (child && child.depth > r.depth && child.text === r.text) continue; // a heading and the text in it
    const before = rows.slice(0, i).findLast((b) => b.text && b.text !== r.text)?.text ?? "", next = rows.slice(i + 1).find((b) => b.text), after = next && !FIELD.test(next.role) ? next.text : ""; // a field "Your answer" below it asks for the number
    if (LABEL.test(plain(before)) && before.length < 32 && /[:#]\s*$|^\S+(?:\s\S+)?$/.test(before)) continue;
    if (LABEL.test(plain(after)) && after.length < 24 && !/\d/.test(after)) continue;
    one.push({ digits, at: i });
  }
  const out = [];
  for (const o of one) {
    const last = out.at(-1);
    if (last?.row && o.digits.length === 1 && o.at - last.end <= 2) { last.digits += o.digits; last.end = o.at; continue; }
    out.push({ digits: o.digits, end: o.at, row: o.digits.length === 1 });
  }
  return [...new Set(out.map((o) => o.digits))];
}

/** What a game page shows now. */
export function gamePage(tree) {
  const all = String(tree ?? "").split("\n").map(readLine).filter(Boolean), web = all.findIndex((e) => /^(?:html content|web area)$/.test(e.role));
  let end = web + 1;
  while (web >= 0 && end < all.length && all[end].depth > all[web].depth) end++;
  const rows = (web >= 0 ? all.slice(web + 1, end) : all).map((e) => ({ ...e, text: String(e.name || (FIELD.test(e.role) ? "" : e.value) || "").trim() }));
  const can = rows.filter((e) => PRESSED.test(e.role) && !e.states.includes("disabled")), texts = rows.filter((e) => e.text && !PRESSED.test(e.role) && !FIELD.test(e.role)).map((e) => e.text);
  const digit = can.filter((e) => /^\d$/.test(e.text)), pad = digit.length === 10 && new Set(digit.map((e) => e.text)).size === 10 ? Object.fromEntries(digit.map((e) => [e.text, e.n])) : null;
  const named = (re) => can.filter((e) => re.test(plain(e.text))), first = rows.indexOf(digit[0]), last = rows.indexOf(digit.at(-1));
  const beside = pad ? rows.filter((e, i) => i > first && i <= last + 6 && /button/.test(e.role) && !e.states.includes("disabled") && !/^\d$/.test(e.text)) : [];
  return {
    pad, texts: new Set([...texts, ...can.map((e) => e.text)].map(plain).filter(Boolean)), numbers: numbersOf(rows), counters: { level: counter(texts, "level|stage|niveau|nivel|stufe"), score: counter(texts, "score|points|punkte|puntos") },
    fields: rows.filter((e) => FIELD.test(e.role) && !/search|password|email|url/.test(e.role) && !e.states.includes("disabled") && !/^\w+:\/\/|\.\w{2,}\//.test(e.value) && !/search|email|e-mail|name|comment/i.test(`${e.name} ${e.help}`)),
    start: named(START), again: named(AGAIN), next: named(NEXT), submit: can.filter((e) => SUBMIT.test(plain(e.text)) || SUBMIT_SIGN.test(e.text)),
    // On a pad the button that hands the number in may have no name, only a sign: what stands beside the digits and is not the one that deletes.
    unnamed: beside.filter((e) => !plain(e.text) && !DELETE_SIGN.test(e.text) && !SUBMIT_SIGN.test(e.text)), rows,
    deletes: beside.filter((e) => DELETE.test(plain(e.text)) || DELETE_SIGN.test(e.text)),
  };
}
/** What stands there now and did not before. */
export const fresh = (page, before) => [...page.texts].filter((t) => !before.texts.has(t));
