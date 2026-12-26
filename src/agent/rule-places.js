// Where the rule of a site led to, once it has worked: "Wikipedia, first the Contents page" -> its address. The next time Jarvis goes straight
// there instead of looking for the link again, which took longer and failed on a busy Mac. Looked for afresh every two weeks.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { platform } from "../platform/index.js";

const KEEP_MS = 14 * 86_400_000, LONGEST = 200;
const file = () => process.env.OPENSKYDIVE_RULE_PLACES || (process.env.NODE_TEST_CONTEXT ? null : join(platform.stateDir(), "rule-places.json"));
const keyOf = (place, act) => `${place}|${act}`.toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, " ").trim();
const all = () => { try { return JSON.parse(readFileSync(file(), "utf8")) ?? {}; } catch { return {}; } };

export function placeOfRule(place, act, now = Date.now()) {
  const p = file() && all()[keyOf(place, act)];
  return p && now - p.at < KEEP_MS && /^https?:\/\//.test(p.url) ? p.url : null;
}

/** `url`: null forgets it. */
export function learnPlace(place, act, url, now = Date.now()) {
  if (!file() || (url && (url.length > LONGEST || !/^https?:\/\//.test(url)))) return;
  const { [keyOf(place, act)]: _, ...rest } = all();
  try { mkdirSync(dirname(file()), { recursive: true }); writeFileSync(file(), JSON.stringify(url ? { ...rest, [keyOf(place, act)]: { url, at: now } } : rest, null, 1), { mode: 0o600 }); } catch { /* the next time it looks again */ }
}
