// "Turn the sound down to twenty percent" was heard as "down to 80%", and at 40 % it got louder (M2, 27 Dec 2026). A direction is heard more
// surely than a number: "down" never ends above what it is now, "up" never below. Then nothing is changed and the number is asked for.
import { saidWords } from "../../rules/index.js";
import { digits } from "../plain-words.js";

const DOWN = /\b(?:down|quieter|softer|lower|less|smaller|reduce|decrease|dim|dimmer|darker|baisse[rz]?|diminue[rz]?|moins|baja|bajar|menos)\b/i;
const UP = /\b(?:up|louder|higher|more|raise|increase|brighter|monte[rz]?|augmente[rz]?|plus|sube|subir|mas|más)\b/i;
const CLAUSES = /[.;!?]+(?=\s|$)|,|\b(?:and then|then|and|puis|et|y)\b/i;
const CLOSE = 1.5; // percent: the same level, said once more

/** Which way the words go that name this number: "down", "up" or null (no direction, or both). */
export function wayTo(percent, said) {
  const n = String(Math.round(percent));
  for (const words of [...said].reverse()) {
    const part = String(words).split(CLAUSES).find((c) => c && (digits(c).match(/\d+/g) ?? []).includes(n));
    if (part) { const down = DOWN.test(part), up = UP.test(part); return down === up ? null : down ? "down" : "up"; }
  }
  return null;
}

/** Why `percent` may not be set while it is at `now`, or null. `what`: "volume", "screen brightness" … */
export function against(what, percent, now, said = saidWords()) {
  const way = Number.isFinite(now) ? wayTo(percent, said) : null, off = percent - now;
  if (!way || (way === "down" ? off <= CLOSE : off >= -CLOSE)) return null;
  return `error: nothing was changed. They said ${way}, and ${Math.round(percent)} percent is ${way === "down" ? "more" : "less"} than now: the ${what} is ${Math.round(now)} percent. The number was most likely misheard: ask in one short sentence which number they mean, and say what it is now`;
}
