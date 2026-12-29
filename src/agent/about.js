// Questions about Jarvis itself that need no model: "what's new?", "which version are you?". Answered from docs/product/news.json, the same list
// Settings shows; tools/publish.sh takes no version that is not in it.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FILE = join(ROOT, "docs", "product", "news.json");
const RUNNING = (() => { try { return JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version; } catch { return ""; } })();
let list;
export const news = () => (list ??= (() => { try { return JSON.parse(readFileSync(FILE, "utf8")); } catch { return []; } })());

const plain = (t) => String(t ?? "").toLowerCase().replace(/[’`]/g, "'").replace(/[?!.,]+/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:hey |ok |okay )?jarvis /, "").replace(/ (?:please|jarvis)$/, "");
const NEW = /^(?:(?:so )?what(?:'s| is|s) new(?: (?:in|with|about) (?:you|jarvis|(?:the |this |your )?(?:latest |new |newest |last )?(?:version|update)))?|what(?:'s| has| did you)? change[d]?(?: in (?:the |this |your )?(?:latest |new |newest |last )?(?:version|update))?|what can you do now that you could(?:n't| not) before|what did (?:the|your) (?:last |latest |new )?update (?:do|bring|change))$/;
const VERSION = /^(?:(?:what|which) version (?:are you|of (?:jarvis|you) (?:is this|am i using|do i have|are you)|is this|do i have)|what(?:'s| is) your version(?: number)?)$/;

/** The answer, or null when that is not the question. `version` is the running one. */
export function aboutAnswer(text, version = RUNNING, all = news()) {
  const p = plain(text), mine = all.find((n) => n.version === version) ?? all[0];
  const two = /^(.+?) and (.+?)(?: in it)?$/.exec(p); // "which version are you, and what is new in it?" took 25 s of searching (29 Dec 2026)
  if (two && VERSION.test(two[1]) && NEW.test(two[2])) return [aboutAnswer(two[1], version, all), aboutAnswer(two[2], version, all)].filter(Boolean).join(" ") || null;
  if (VERSION.test(p)) return version ? `I am version ${version}.` : null;
  if (!NEW.test(p) || !mine) return null;
  return `New in version ${mine.version}: ${[mine.line, ...mine.changes].slice(0, 4).join(" ")}`;
}
