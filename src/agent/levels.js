// What the sound and the brightness were before Jarvis last changed them, so that "back to how it was" can be done at once, also after the
// sentence is over (31 Dec 2026: it took 17.6 s and gave up).
const KEEP_MS = 3 * 60_000;
let last = null;

/** `kind`: "volume" or "brightness"; `was` and `is` in percent. */
export const levelChanged = (kind, was, is, at = Date.now()) => { if (Number.isFinite(was) && Number.isFinite(is) && Math.round(was) !== Math.round(is)) last = { kind, was: Math.round(was), at }; };
/** Something else was done since: "how it was" no longer means a level. */
export const levelPassed = () => { last = null; };
export const lastLevel = (now = Date.now()) => (last && now - last.at < KEEP_MS ? last : null);

const BACK = /^(?:(?:and|now|please|then)\s+)*(?:(?:put|set|turn|change|bring|make|go)\s+(?:(?:it|that|this|the (?:screen|display|brightness|sound|volume))\s+)?)?back (?:to )?(?:how|what|where|the way) (?:it|that) was(?: before)?(?: please)?$/i;
/** The call that brings the last changed level back, or null. */
export function backToLevel(t, now) {
  const l = BACK.test(String(t).trim().replace(/[.!?]+$/, "")) ? lastLevel(now) : null;
  if (!l || (/\b(?:sound|volume)\b/i.test(t) && l.kind !== "volume") || (/\b(?:screen|display|brightness)\b/i.test(t) && l.kind !== "brightness")) return null;
  return l.kind === "volume" ? { name: "mac_settings", args: { volume: String(l.was) } } : { name: "mac", args: { do: "brightness", to: String(l.was) } };
}
