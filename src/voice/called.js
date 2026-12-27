// A second pair of ears for the name. The Mac's dictation waits for "Jarvis" and nearly never misses it at an ordinary speed; called fast, it
// missed three of nine (27 Dec 2026). The voice model reads the first moments of what was said as well, and tells whether somebody was called.
// Measured on every recorded sentence of the tests: the name was found in no sentence that did not have it (293 of them).
const CALL = "(?:(?:hey|hay|hi|hello|ok|okay|ey|ay|a|et|hé|salut)\\W+){0,2}";
const NAMES = "jarvis|jervis|jarvi|jarves|jarvus|javis|jarviss|jarvys|garvis|charvis";
const PLAIN = new RegExp(`^\\W*(?:(?:um|uh|euh)\\W+)?${CALL}(?:${NAMES})\\b`, "i");
// What it writes for a "Hey Jarvis" said very fast, each seen in a recording: Chargus, Jargus, charges, Chavez, drivers, "page office", "page artists".
// A word that sounds like the name counts only after a greeting, and never when it is somebody's name.
const FAST = /^\W*(?:(?:hey|hay|ey|ay|hej)\W+(?!georges\b)(?:ch|j|g|dr)[aeiou]{1,2}(?:r?[vfgjb]|rd)[aeiou]{1,2}r?[sz]\b|page\W?(?:office|artists|ar[vg]?[ie]s)\b)/i;

export const isCalled = (text) => PLAIN.test(String(text ?? "")) || FAST.test(String(text ?? ""));

/** Sound as it comes over the wire (16 bit, 16 kHz, one channel, base64), for the recogniser. */
export function samplesOf(pcm) {
  const b = Buffer.from(String(pcm ?? ""), "base64"), n = Math.floor(b.length / 2), out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) out[i] = b.readInt16LE(i * 2) / 32768;
  return out;
}
