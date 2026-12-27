// "Play the number memory game until level eight": which game, and until when. Every word has to be understood; one that is not (a song, a time,
// a second request, "I'll play it myself") leaves the sentence to Claude. The words decide with the page in front: its title says which game it is.
import { heardNames, plainSpeech } from "../plain-speech.js";
import { digits } from "../plain-words.js";
import { settled } from "../settled.js";

const NUMBER = /\b(?:(?:number|digit) memory|(?:the )?numbers? (?:game|test)|memory (?:game|test) with numbers|(?:remember|memori[sz]e|repeat) (?:the )?(?:numbers?|digits)|(?:jeu de )?mémoire des (?:nombres|chiffres))\b/g;
const PATTERN = /\b(?:simon says|simon|sequence memory|(?:the )?(?:pattern|sequence)(?: memory| game| test)?|(?:the )?(?:colou?rs|lights|couleurs))\b/g;
const TITLES = { number: /\bnumber memory\b|\bdigit (?:span|memory)\b|\bmémoire des (?:nombres|chiffres)\b/i, pattern: /\bsimon\b.*\bgame\b|\bgame\b.*\bsimon\b|^simon\b|\bsequence memory\b|\bpattern memory\b|\bmemory (?:pattern|sequence)\b/i };
const FR = { un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20 };
const BEFORE = "(?:\\b(?:until|till|to|up to|past|before|at|reach(?:ed)?|jusqu(?:'|’)?\\s?(?:au|à)|(?:you|we)(?:'ve|’ve| have)?|passed|remembered|repeated|copied|played|got|get|done|reach|is|of|a|an|the|score|have|in|you're|you are|finished|don't stop|stop) )*";
/** What says until when, with the words before it that belong to it. */
const GOALS = [
  ["score", new RegExp(`${BEFORE}(?:score (?:is |of |reaches )?(\\d+)|(\\d+) points)\\b`)],
  ["level", new RegExp(`${BEFORE}(?:level|stage|niveau) (\\d+)\\b`)],
  ["row", new RegExp(`${BEFORE}(?:row of (\\d+)(?: right| correct)?|(\\d+) in a row(?: right)?|(\\d+) (?:digits|numbers|colou?rs|lights)(?: long| right)?)\\b`)],
  ["round", new RegExp(`${BEFORE}(\\d+) rounds\\b`)],
  ["", /\b(?:up to|until|till|to) (\d+)(?: this time)?\b/],
];
const SITE_WORDS = 3;
const FAR = /\bas (?:far|long) as (?:you can|possible)\b/, AGAIN = /\b(?:again|once more|one more|another|encore)\b/;
const KNOWN = new Set(("play do start begin repeat copy keep playing going go on carry continue remember type enter write them in back get me have a an the this that it one more once again another round rounds game games test over try further farther memory page website site here now but to and with "
  + "of for up time right at please thanks joue jouer au à le la jeu mémoire encore ce 1").split(" "));
const ASKS = /^(?:(?:please|now|then|ok|okay|hey|jarvis) )*(?:play|do|start|begin|repeat|copy|keep|try|remember|memori[sz]e|get|again|once|one more|another|go|continue|carry|joue|encore)\b/;

const numbers = (s) => digits(s.replace(/\bone more\b/g, "once more")).replace(/(?<=\bniveau )(\p{L}+)/gu, (w) => FR[w] ?? w);

/** {game, goal, again, rest} or null. `rest`: words that can only be the name of the site. */
export function playWords(said) {
  let t = numbers(settled(heardNames(plainSpeech(String(said ?? "")))).toLowerCase().replace(/[’]/g, "'").replace(/[.,!;:]+/g, " ").replace(/\s+/g, " ").trim()).replace(/\b(\p{L}+) \1\b/gu, "$1").replace(/^let's |^(?:can|could|would|will) you (?:please )?|^i(?:'d| would)? (?:want|like) you to /, "").trim();
  if (/\?/.test(t) && !/^(?:play|do|get|start)/.test(t)) return null;
  t = t.replace(/\?/g, "").trim();
  if (!ASKS.test(t)) return null;
  const whole = t;
  let goal = null;
  for (const [of, re] of GOALS) { const m = re.exec(t); if (m) { goal = { of, n: Number(m.slice(1).find(Boolean)) }; t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`; break; } }
  const far = FAR.test(t), again = AGAIN.test(t);
  t = t.replace(FAR, " ");
  const number = t.match(NUMBER), pattern = t.replace(NUMBER, " ").match(PATTERN);
  if (number && pattern) return null;
  const rest = t.replace(NUMBER, " ").replace(PATTERN, " ").split(/\s+/).filter((w) => w && !KNOWN.has(w));
  // Words nobody here knows can only be the site ("on Memozor"): anything else is another request, and Claude begins with it at once.
  if (rest.length > SITE_WORDS || (rest.length && !whole.includes(` on ${rest.join(" ")}`) && !whole.includes(` at ${rest.join(" ")}`))) return null;
  const named = !!(number || pattern) || /\b(?:memory )?(?:game|test)\b|\bmemory\b/.test(t);
  return goal || named || again ? { game: number ? "number" : pattern ? "pattern" : null, goal, far, again, named, rest } : null;
}

/** The game that the page in front is, by its title; or as it was played there before. */
export const gameOf = (title, last = null) => Object.keys(TITLES).find((k) => TITLES[k].test(String(title ?? ""))) ?? (last && last.title === title ? last.game : null);

/** What is played now: {game, goal: {of, n} | null, again}, or null. `last`: {game, title, goal} of the last one. */
export function playFor(said, title, last = null) {
  const w = typeof said === "string" ? playWords(said) : said, game = gameOf(title, last), same = last && last.title === title;
  if (!w || !game || (w.game && w.game !== game)) return null;
  const at = ` ${String(title).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  if (w.rest.some((r) => !at.includes(` ${r} `))) return null;
  if (!w.goal && !w.named && !same) return null; // only "again", and nothing was played here
  const goal = w.goal ? { of: w.goal.of || (game === "pattern" ? "row" : "level"), n: w.goal.n } : w.again && !w.far && same ? last.goal : null;
  return { game, goal, again: w.again };
}
