// What lost rounds have taught, as rules that are true of every round, for the first judgement (place.js), when RULES_USED. The fixed ones were written from the lessons
// of 33 saved rounds (30 Dec 2026). Of the 21 below 4,950 points, 11 had the right country and took a clue found all over it for one part, 5 misread a clue
// or a look-alike on the map, 2 left a sign unread, 2 were right but pinned roughly, 1 mixed up two countries. New ones join by themselves: after each lost round the one who looks back on it names the two regions and what tells
// them apart (notes.js); the same two regions a second time, in another round, are a rule. No rule names a village, a street or coordinates.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { platform } from "../../platform/index.js";

/** Whether the first judgement reads them. Not yet: on 32 rounds they were not written from, each judged two to four times, they changed nothing
 *  (30 Dec 2026: 17 held back -1 +- 35 points a round, 15 played later +9 +- 17; rounds over 100 km off 5 of 17 and 4 of 15 as before). The strong model
 *  misses the same rounds in the same way every time. To be measured again, on rounds that are not in the list above, once new causes have come together. */
export const RULES_USED = false;

/** How to weigh what is seen. */
export const WEIGH = "From your own lost rounds: most were in the right country and the wrong part of it, because a clue found all over a country (its road lines, poles, soil, crops, flag, a national slogan) was taken for one district. So first list every part of the country, and every neighbour, where all you see is found; then look for the one clue that rules parts out: a phone's area code, a road number's prefix, a plate, relief on the horizon, how dry it is, the sun's height, crops that need warmth. With such a clue, take that part. Without one, answer the middle of all that is left, where most roads are, never one corner of it and never a town only because you know it. A bridge, arch, reservoir or street plan that looks alike names nothing: NAMED needs letters you read.";
/** Regions that were mixed up, and what tells them apart. */
export const KNOWN = [
  "Bare eroded grass hills with a dirt track: Georgia and Azerbaijan, but as well the foothills of Uzbekistan, Kyrgyzstan and Tajikistan (irrigation ditches lined with trees, high courtyard walls below).",
  "Brazil: caatinga scrub covers the inland from northern Minas Gerais over all Bahia to Ceará and Piauí; cerrado with red soil from Minas over all Goiás to Mato Grosso and Tocantins; phone codes 31-38 Minas, 61 Brasília, 62 64 Goiás, 63 Tocantins, 65 66 Mato Grosso, 71-77 Bahia, 91 93 94 Pará, 98 99 Maranhão; road prefixes GO, BA, MG, PA; \"rota de fuga\" signs stand below dams.",
  "India: Devanagari is the whole north from Rajasthan to Bihar, a slogan of the 75 years of independence is everywhere; plates UP, RJ, MP, HR, BR tell. Kerala's red soil, coconuts and villas reach from its north to its south end.",
  "Mongolia: blocks of flats beside yurt yards are every province's capital; wooded or high ridges mean the west, centre and north, flat steppe the east.",
  "Prairie: oil tanks and wheat are Saskatchewan and Alberta as well as North Dakota and Montana; kilometres or miles on signs, and plates, tell.",
  "Latvia and Estonia: sandy pine flats lie on the open sea as well as on the Gulf of Riga.",
  "Tropical north of Australia: ranges and red gravel from the Kimberley to Katherine; plates and road signs tell.",
];

const MOST = 5, LONGEST = 200, TWICE = 2, KEPT = 300;
const FILE = () => join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), "geoguessr-causes.json");
/** Letters, figures and plain marks only: these words are read by a model later, and a street picture may have put anything into them. */
const plain = (s, most) => { const t = String(s ?? "").replace(/[^\p{L}\p{M}\p{N} ,;:'().\-/]+/gu, " ").replace(/\s+/g, " ").trim(); return t.length <= most ? t : t.slice(0, most + 1).replace(/\s?\S*$/, "") || t.slice(0, most); };
const NONE = /^(?:none|unknown|nothing|n\/?a|-)?$/i, NUMBERS = /-?\d{1,3}\.\d{2,}/;

/** The last line of a look back: CAUSE mixed | TOOK Georgia | WAS Uzbekistan | CLUE ... -> { lesson, cause }. */
export function causeIn(text) {
  const said = String(text ?? ""), m = /^[^\w\n]*CAUSE\W+(missed|misread|mixed|nothing)\b(.*)$/im.exec(said);
  if (!m) return { lesson: said.trim(), cause: null };
  const part = (name) => { const v = plain(new RegExp(`\\b${name}\\b[\\s:]+([^|]*)`).exec(m[2])?.[1], 140); return NONE.test(v) || NUMBERS.test(v) ? null : v; };
  return { lesson: said.replace(m[0], "").trim(), cause: { why: m[1].toLowerCase(), took: part("TOOK"), was: part("WAS"), clue: part("CLUE") } };
}

export function causes() { try { const all = JSON.parse(readFileSync(FILE(), "utf8")); return Array.isArray(all) ? all : []; } catch { return []; } }
/** Kept apart from the rounds, of which only the last 60 stay. */
export function keepCause(id, cause) {
  if (!cause) return;
  const all = [...causes().filter((c) => c.id !== id), { id, ...cause }].slice(-KEPT);
  try { mkdirSync(join(FILE(), ".."), { recursive: true }); writeFileSync(FILE(), JSON.stringify(all, null, 1)); } catch { /* the game goes on without it */ }
}

/** The mix-ups that came back, the most frequent first: at most five, each at most 200 letters. */
export function learned(all = causes()) {
  const pairs = new Map();
  for (const c of all) {
    if (!c.took || !c.was || c.took.toLowerCase() === c.was.toLowerCase()) continue;
    const key = [c.took, c.was].map((s) => s.toLowerCase()).sort().join("|"), p = pairs.get(key) ?? { n: 0, took: c.took, was: c.was, clue: null };
    pairs.set(key, { ...p, n: p.n + 1, clue: c.clue ?? p.clue });
  }
  return [...pairs.values()].filter((p) => p.n >= TWICE).sort((a, b) => b.n - a.n).slice(0, MOST).map((p) => plain(`${p.took} and ${p.was}, mixed up ${p.n} times${p.clue ? `: ${p.clue}` : ""}`, LONGEST).replace(/[.;,:]*$/, "."));
}
/** All of it, as the first judgement reads it. */
export const rulesText = (all) => { const more = learned(all); return `${WEIGH} Known mix-ups. ${[...KNOWN, ...more].join(" ")}`; };
