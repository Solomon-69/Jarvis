// Which map of GeoGuessr is meant, and its address. "Play GeoGuessr" alone is A Community World; every other map goes straight to its address too:
// no searching on the site, no clicking around (Solomon, 29 Dec 2026). The list: the site's own list of its 126 maps and the most played ones of
// others (29 Dec 2026). An address found later is kept in <state>/geoguessr-maps.json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { platform } from "../../platform/index.js";

const KNOWN = JSON.parse(readFileSync(new URL("../../maps/geoguessr-maps.json", import.meta.url), "utf8"));
export const STANDARD = "a community world";
const FILE = () => join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), "geoguessr-maps.json");
const learned = () => { try { return JSON.parse(readFileSync(FILE(), "utf8")); } catch { return {}; } };

const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\b(?:map|maps|the|a|an)\b/g, " ").replace(/\s+/g, " ").trim();
/** Names people use for a map that is called something else. */
const ALSO = { acw: STANDARD, "community": STANDARD, aaw: "an arbitrary world", "arbitrary": "an arbitrary world", "united states": "usa", america: "usa", "united kingdom": "united kingdom", uk: "united kingdom", britain: "united kingdom", turkey: "türkiye", "whole world": "world", "world map": "world", holland: "netherlands" };
const names = () => { const all = { ...KNOWN, ...learned() }; return [...Object.entries(all), ...Object.entries(ALSO).filter(([, to]) => all[to]).map(([k, to]) => [k, all[to]])]; };

/** {name, slug} of a map by its name, or null. */
export function mapNamed(name) {
  const want = plain(name);
  const hit = want && names().find(([n]) => plain(n) === want);
  return hit ? { name: hit[0], slug: hit[1] } : null;
}

export const addressOf = (slug) => `https://www.geoguessr.com/maps/${slug}`;

/** Keeps the address of a map that was not in the list. */
export function learnMap(name, slug) {
  if (!name || !/^[\w-]{2,40}$/.test(slug ?? "") || mapNamed(name)) return false;
  try { mkdirSync(dirname(FILE()), { recursive: true }); writeFileSync(FILE(), JSON.stringify({ ...learned(), [String(name).toLowerCase()]: slug })); return true; } catch { return false; }
}

/** With the ways the microphone writes the name: "jio guesser", "geo guessing", "Geo Guest". */
const GAME = /\b(?:(?:geo|jio|gio|gia|jia|geyo|jeo|deo)[ -]?(?:gues+e?rs?|gues+ing|guest|gas+er|gesser)|(?:g|gee|giga|gi)[ -]?(?:gues+e?rs?|ges+ers?|gas+ers?))\b/i; // "Play G guesser": 30 Dec 2026
const STARTS = /\b(?:play|start|open|launch|begin|do|run|go (?:to|on|into)|let'?s|have|another|again|new|fire up|put on|jouer?|joue|lance|spiel\w*|juega|want|time for|up for)\b/i;
/** Not a wish to play now: a question about it, an end to it, or a game against others, which the AI sets up. */
const NOT = /^\W*(?:close|quit|leave|stop|exit|pause|how|what|why|who|when|where|which|explain|is|are|does|did|don'?t|never|write|note|remind|search|email|message|take a)\b|\b(?:about geo|duels?|party|parties|friends?|against|versus|battle royale|streaks?|quiz|daily challenge|(?:create|make) (?:a|me a|my own) map|settings|account|profile|leader ?boards?|website for|history|statistics|later|tomorrow|tonight|remind me|(?:don'?t|do not|never|without) (?:play|open|start))\b/i;
const ON = /\b(?:on|in|with|using|auf|sur|en) (?:the |a |an )?(.+?)(?: map)?(?= (?:and|then|please|for me|now|in (?:safari|chrome)|as|at|until|with|no move|nmpz|moving|get)\b|\s*[,.;!?]|\s*$)/gi;
/** Words that say nothing about the map: only next to these, or at the edge, is a name in the sentence the map's. "A Diverse World" is not "World". */
const FILL = new Set("play playing start open launch begin do run go to on into in let s lets have another again new fire up put with using please now for me us round rounds game games of geoguessr geoguesser geoguesser and then hey jarvis can could you would want i d like some one more just quickly fast get this time is it my your best perfect every each until as at no move moving nmpz safari chrome explain while whole official complete time jouer joue sur en auf".split(" "));

/** The map a sentence wants to play on now: {name, slug}; null when it wants no game, or a map nobody here knows. */
export function wantedMap(words) {
  const t = String(words ?? "").replace(/[’]/g, "'").trim();
  if (!GAME.test(t) || NOT.test(t) || t.length > 400 || !(STARTS.test(t) || new RegExp(`^\\W*(?:(?:hey )?jarvis\\W+)?${GAME.source}\\W*(?:please)?\\W*$`, "i").test(t))) return null;
  const w = plain(t).split(" "), alone = (x) => x === undefined || FILL.has(x) || /^\d+$/.test(x);
  const hit = names().map(([name, slug]) => ({ name, slug, key: plain(name).split(" ") })).sort((a, b) => b.key.length - a.key.length || b.key.join("").length - a.key.join("").length)
    .find(({ key }) => key[0] && w.some((_, i) => key.every((k, n) => w[i + n] === k) && alone(w[i - 1]) && alone(w[i + key.length])));
  if (hit) return { name: hit.name, slug: hit.slug };
  if (/\b(?:open|launch|start|go to)\b/i.test(t) && !/\b(?:play|round|game|another|again)\b/i.test(t) && !/\bstart\b/i.test(t)) return null; // "Open GeoGuessr" opens the site
  // Words after "on" that name no map known here: the AI looks for it, and the standard map would be the wrong one.
  for (const m of t.replace(GAME, " ").matchAll(ON)) if (!/^(?:with|using)\b(?!.*\bmap\b)/i.test(m[0]) && plain(m[1]) && !/^(?:safari|chrome|(?:my |this |the )?(?:mac|macbook|computer|screen|browser|laptop)|full ?screen|new tab|same tab|front|background|me|us|once|time|moving|move|no move|nmpz|fast|total|all rounds?|each round|every round|your best|.{0,20}\b(?:rounds?|points?|minutes?|seconds?|score|mode)\b.*)$/i.test(m[1].trim())) return null;
  return { name: STANDARD, slug: KNOWN[STANDARD] };
}
