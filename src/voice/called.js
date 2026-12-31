// A second pair of ears for the name. The Mac's dictation waits for "Jarvis" and nearly never misses it at an ordinary speed; called fast, it
// missed three of nine (27 Dec 2026). The voice model reads the first moments of what was said as well, and tells whether somebody was called.
// Measured on every recorded sentence of the tests: the name was found in no sentence that did not have it (293 of them).
const CALL = "(?:(?:hey|hay|hi|hello|ok|okay|ey|ay|a|et|hé|salut)\\W+){0,2}";
const NAMES = "jarvis|jervis|jarvi|jarves|jarvus|javis|jarviss|jarvys|garvis|charvis";
const PLAIN = new RegExp(`^\\W*(?:(?:um|uh|euh)\\W+)?${CALL}(?:${NAMES})\\b`, "i");
// What it writes for a "Hey Jarvis" said very fast, each seen in a recording: Chargus, Jargus, charges, Chavez, drivers, "page office", "page artists".
// A word that sounds like the name counts only after a greeting, and never when it is somebody's name.
const FAST = /^\W*(?:(?:hey|hay|ey|ay|hej)\W+(?!georges\b)(?:ch|j|g|dr)[aeiou]{1,2}(?:r?[vfgjb]|rd)[aeiou]{1,2}r?[sz]\b|page\W?(?:office|artists|ar[vg]?[ie]s)\b)/i;

// Taken for a word that begins like the name: "Hey JavaScript", "Hey Jarvett" (31 Dec 2026). Only after a greeting; "Javier" is somebody's name.
const NEAR = /^(\W*(?:(?:um|uh|euh)\W+)?)(?:hey|hay|hi|hello|ok|okay|ey|ay)\W+(?:jarv[aeiou]\w*|java(?:script|s)?)\b/i;
/** The same words with the name spelt right where it was only nearly heard, so that everybody after this knows it was called. */
export const nameRight = (text) => { const t = String(text ?? ""); return PLAIN.test(t) ? t : t.replace(NEAR, "$1Hey Jarvis"); };

const GAP = "[^\\p{L}\\p{N}]";
/** Names as a piece of a pattern: only letters and digits of them, and any marks between the words. */
const piece = (names) => (Array.isArray(names) ? names : []).slice(0, 80).map((n) => (String(n).slice(0, 40).match(/[\p{L}\p{N}]+/gu) ?? []).join("\\W*")).filter(Boolean).join("|");

/** The other name anywhere in a sentence. */
export const saysOwn = (text) => { const mine = piece(given.names); return mine !== "" && new RegExp(`(?<![\\p{L}\\p{N}])(?:${mine})(?![\\p{L}\\p{N}])`, "iu").test(String(text ?? "")); };

let given = {};
/** The user's other name for this process; without `own` the checks use it. */
export const setOwn = (own) => { given = { names: own?.names ?? [], greeted: own?.greeted ?? [] }; };
export const ownName = () => given;

/** `own`: the other name the user gave it (OwnName.swift): `names` count like Jarvis, `greeted` are everyday words and need a "hey". */
export function isCalled(text, { names, greeted } = given) {
  const t = String(text ?? ""), mine = piece(names), words = piece(greeted);
  // \W knows no letters but a to z: with a name in another script it would swallow whole words.
  const hey = (one) => new RegExp(`^${GAP}*(?:(?:um|uh|euh)${GAP}+)?${one}(?![\\p{L}\\p{N}])`, "iu");
  return PLAIN.test(t) || FAST.test(t) || NEAR.test(t) || (mine !== "" && hey(`${CALL.replaceAll("\\W", GAP)}(?:${mine})`).test(t)) || (words !== "" && hey(`(?:hey|hay|hi|hello|ok|okay|hé|salut)${GAP}+(?:${words})`).test(t));
}

/** Sound as it comes over the wire (16 bit, 16 kHz, one channel, base64), for the recogniser. */
export function samplesOf(pcm) {
  const b = Buffer.from(String(pcm ?? ""), "base64"), n = Math.floor(b.length / 2), out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) out[i] = b.readInt16LE(i * 2) / 32768;
  return out;
}
