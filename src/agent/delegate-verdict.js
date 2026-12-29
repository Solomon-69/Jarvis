// Whether a delegated run (delegate.js: an MCP agent such as Antigravity on Windows or Claude Code decides) really
// finished. Founder 2026-12-21: a task that was not done never shows as done; it is refunded and says why.
// The agent's reply alone is not proof, so the run ends unfinished when:
//   - the reply says so: reply(done: false), or text starting "NOT DONE:" / "未完成：" (verify.js notDoneClaim), or
//     an honest failure sentence ("无法删除…", "Could not open…") that forgot the prefix
//   - an act on a high-risk app was refused (executor/highrisk.js) and nothing else did the job: a browser refusal
//     counts as done only once open_app opened a page in a browser (url or search, PR #69), since that needs no input
import { knownHighRisk, highRiskText } from "../executor/highrisk.js";
import { notDone, notDoneClaim } from "./verify.js";
import { askAgain, garbled } from "../voice/garbled.js";

// A reply that opens with a failure: the model meant "not done" without the prefix.
const FAILED = /^\s*\**\s*(?:抱歉[，,]?\s*)?(?:无法|未能|没能|没有能|不能|做不到|失败|Unable to|Could not|Couldn't|Cannot|Can't|I (?:could not|couldn't|was unable|am unable|cannot|can't|(?:didn't|did not|haven't|have not) (?:get|got|manage|reach|finish|find|found|succeed|complete)))/i;
const STOPS = /\bI(?:'m| am|'ve| have)? (?:stopping|stopped|giving up|given up|gave up)(?: here| now| there)?\b/i;

const NOTHING = /^\W*nothing\W*$/i;

// "Not done: Saved “York with the children” in Documents … the child's price is unconfirmed": the page was made and saved, and only a fact on it is not
// certain (twice, 28 Dec 2026). That is a finding to tell, no job left undone. Anything else that did not work keeps it unfinished.
const MADE_BY = /^(?:textedit|pages|numbers|keynote|notes|make_table|save_pdf|slides|files)$/, MADE = /^ok: (?:saved|made|wrote|created)\b/i;
const SAYS_MADE = /^\W*(?:not done[:.]?\s*)?(?:I(?:['’]ve| have)? )?(?:saved|made|created|wrote|written)\b/i, UNSURE = /\b(?:confirm\w*|unconfirmed|provisional|verif\w+|not (?:yet )?(?:published|announced|stated|given)|(?:still )?need(?:s)? checking|check(?:ed)?)\b/i;
const CANNOT = /\b(?:could not|couldn['’]?t|cannot|can['’]?t|unable to|(?:was|were|is|are)(?:n['’]?t| not) able to|did(?:n['’]?t| not)|have(?:n['’]?t| not)|has(?:n['’]?t| not)|failed|missing|blocked|refused)\b(?! (?:be )?(?:confirm|verif|find (?:a |an |the |any )?(?:[\p{L}’']+ ){0,3}(?:price|prices|hours|times|dates?)\b))/iu;
const onlyUnsure = (text) => SAYS_MADE.test(text) && UNSURE.test(text) && !CANNOT.test(text.replace(/^\W*not done[:.]?\s*/i, ""));

const textOf = (result) => result?.content?.find((c) => c.type === "text")?.text ?? "";

/** Whether an answer says that the work was done. */
export const claimsDone = (answer, done, said = []) => { const t = String(answer ?? "").trim(); return done !== false && done !== "false" && !NOTHING.test(t) && !FAILED.test(t) && !STOPS.test(t) && !notDoneClaim(t, said) && !t.endsWith("?"); };

export class DelegateOutcome {
  constructor() { this.refused = null; this.webOpened = false; this.damaged = []; this.made = false; }

  // One answered tool call of the run.
  note(name, args = {}, result) {
    const said = textOf(result);
    if (MADE_BY.test(name) && !result?.isError && MADE.test(said)) this.made = true;
    // A tool did the rest and proved that one file is damaged (unpack.js): that is a finding to tell, no job left undone, and nobody tries it again.
    const hurt = /^ok: [^]*?\nDAMAGED[^\n]*\n((?:[^\n]+: [^\n]+\n?)+)/.exec(said);
    if (hurt) this.damaged.push(...hurt[1].split("\n").map((l) => /^(.+?\.\w{2,4}): /.exec(l)?.[1]).filter(Boolean));
    if (name === "open_app" && !result?.isError && (args.url || args.search) && !said.startsWith("error")) this.webOpened = true;
    if ((name === "act" || name === "act_together") && /\bhigh-risk: /.test(said)) {
      const apps = name === "act" ? [args.app] : (Array.isArray(args.plans) ? args.plans.map((p) => p?.app) : []);
      const hit = apps.map((a) => knownHighRisk(a)).find(Boolean) ?? { kind: "sensitive", name: String(apps[0] ?? said.match(/high-risk: (.+?) is /)?.[1] ?? "app") };
      this.refused ??= hit;
    }
  }

  // {ok, text, why} for the agent's reply `answer` (done: the reply's own flag, undefined from an older agent).
  // `before`: what the user said earlier in the conversation.
  verdict(answer, done, said = [], before = []) {
    const text = String(answer ?? "").trim();
    if (NOTHING.test(text) && garbled(said.at(-1), [...before, ...said.slice(0, -1)])) return { ok: true, text: askAgain([...before, ...said.slice(0, -1)]), why: null }; // heard wrongly: asked, not passed over
    if (NOTHING.test(text)) return { ok: true, text: "", why: null, code: "nothing" }; // the words held no request (instructions.js)
    if ((done === false || done === "false") && this.damaged.length && this.damaged.every((n) => text.includes(n) || text.includes(n.replace(/\.\w+$/, "")))) return { ok: true, text: text.replace(/^\W*not done[:.]?\s*/i, ""), why: null };
    if ((done === false || done === "false") && this.made && !this.refused && onlyUnsure(text)) return { ok: true, text: text.replace(/^\W*not done[:.]?\s*/i, ""), why: null };
    const own = notDoneClaim(text, said);
    if (own) return { ok: false, text: own, why: "said not done" };
    if (done === false || done === "false") return { ok: false, text: notDone(text || "—", said), why: "said not done" };
    if (FAILED.test(text) || STOPS.test(text)) return { ok: false, text: notDone(text, said), why: "said it failed" };
    const r = this.refused;
    if (r && !(r.kind === "browser" && this.webOpened)) return { ok: false, text: notDone(highRiskText(r, said), said), why: "high-risk app" };
    return { ok: true, text: text || "Done.", why: null };
  }
}
