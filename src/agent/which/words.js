// "Keep weather and music, close everything else", "close the weather tab, no wait, the football tab, not weather", "don't close weather, only
// football": which tabs, windows or documents are meant, read from the words alone. A sentence is one workflow with blanks: what to do (close,
// reload, go to), which ones (this, all, the others, named ones, all but named ones), of what kind and in which app. Words that do not fit
// whole give null, and an agent reads them: nothing is guessed from half a match. What is really open is looked up later (pick.js).
import { heardNames, plainSpeech } from "../plain-speech.js";

const NOUN = "tabs?|pages?|web ?pages?|web ?sites?|windows?|documents?|docs?|files?|pdfs?|ones?";
const APPS = { safari: "Safari", chrome: "Google Chrome", "google chrome": "Google Chrome", firefox: "Firefox", finder: "Finder", textedit: "TextEdit", "text edit": "TextEdit", preview: "Preview", notes: "Notes", "the browser": "browser", browser: "browser" };
const APP = Object.keys(APPS).sort((a, b) => b.length - a.length).join("|");
const CLOSE = "close(?: down)?|shut(?: down)?|get rid of", KEEP = "(?:only |just )?(?:keep|leave)(?: only| just)?", RELOAD = "reload|refresh", SHOW = "go (?:back )?to|switch (?:back |over )?to|show me|show|open";
const NOT = "don't|do not|never|not", TURN = /^(?:oh )?(?:no,? wait|wait,? no|no,? sorry|sorry,? no|no|wait|actually|sorry|i mean|i meant|scratch that|not that|hold on)$/;
const VERB = `${CLOSE}|keep|leave|only keep|just keep|${RELOAD}|load|${SHOW}|${NOT}|nothing|bring|undo|reopen`;
const EXCEPT = /,?\s+(?:except(?: for)?|excluding|besides?|apart from|other than|aside from|but(?: for)?(?: not)?|without|not)\s+/;
/** Places in a row and words that point: not names, and no title is looked for by them. */
const NO_NAME = /^(?:(?:first|second|third|fourth|fifth|last|next|previous|left|right|middle|newest|oldest|other|others|rest|remaining|same|new|old|two|three|four|five|both|some|few|most|half|any|all|every|each|everything|anything|nothing|something|it|its|them|they|these|those|this|that|there|here|one|me|my|you|your|yourself|jarvis|up|down|off|out|again|app|apps|door|eyes|mouth|deal|sale)\b.*|.*\b(?:which|who|whose|when|because|if|until|unless|after|before|while|i|i'm|i've|we|you|open|close|please|then|every ?day|minutes?|hours?|tomorrow|to the)\b.*)$/;

/** "… and quit PowerPoint", "don't save Monthly Costs", "the recipe page in Safari" in the middle: a second job or a place, no name (1 Jan 2027). */
const OTHER_JOB = new RegExp(`^(?:quit|save|delete|play|pause|stop|send|write|make|put|move|find|tell|turn|start|read)\\s+\\S|\\s(?:in|on|from) (?:my |the )?(?:${APP})$`);

const clean = (s) => s.replace(/^(?:(?:and|then|also|but|or|so|after that|afterwards|next|now|finally|please|just now|ok|okay|well|um|uh)\b[\s,]*)+/, "").replace(/(?:[\s,]+(?:please|thanks|thank you|now|for me|then|too|as well|again please|if you can))+$/, "").trim();
const kindOf = (noun) => (!noun || /^ones?$/.test(noun) ? null : /^(?:tab|page|web)/.test(noun) ? "tab" : /^window/.test(noun) ? "window" : "document");

/** "the garden tab, football and the music page" -> { names, kind, many } or null when one of them is no name. */
function names(words) {
  let kind = null, many = false;
  const list = words.split(/\s*,\s*(?:and\s+|or\s+)?(?:not\s+)?|\s+(?:and|or|&)\s+(?:not\s+)?/).filter(Boolean).map((part) => {
    let s = part.trim().replace(/^(?:the|my|that|a)\s+/, "");
    const of = new RegExp(`^(${NOUN}) (?:with|called|named|about|for|of|that says|saying)(?: the)? (.+)$`).exec(s), after = new RegExp(`^(.+?) (${NOUN})$`).exec(of?.[2] ?? s);
    if (of) { kind ??= kindOf(of[1]); many ||= /s$/.test(of[1]); }
    if (after) { if (!of) { kind ??= kindOf(after[2]); many ||= /s$/.test(after[2]); } s = after[1]; } else if (of) s = of[2];
    return s.replace(/^["“'](.*)["”']$/, "$1").trim();
  });
  if (list.some((n) => OTHER_JOB.test(n))) return null;
  if (!list.length || list.length > 8 || list.some((n) => !n || n.split(" ").length > 6 || NO_NAME.test(n) || !/[\p{L}\p{N}]/u.test(n))) return null;
  return { names: list, kind, ...(many && list.length === 1 && { many: true }) };
}

/** What a request is about: { all | others | self | names, except?, kind, app? }, or null. */
export function target(words) {
  let t = words.trim().replace(/^(?:only|just)\s+/, ""), app = null;
  const at = new RegExp(`\\s+(?:in|of|from|on|inside)\\s+(?:my |the )?(${APP})(?: app| window)?(?=$|,?\\s+(?:except|but|besides?|apart|other than|not)\\b)`).exec(t);
  if (at) { app = APPS[at[1]]; t = `${t.slice(0, at.index)}${t.slice(at.index + at[0].length)}`; }
  const own = new RegExp(`^((?:(?:all|every|each|the|my|other|others|this|of|remaining)\\s+)*)(${APP}) (${NOUN})(?=$|,?\\s+(?:except|but|besides?|apart|other than|not)\\b)`).exec(t);
  if (own && !app) { app = APPS[own[2]]; t = `${own[1]}${own[3]}${t.slice(own[0].length)}`; }
  const got = (more) => ({ ...more, ...(app && { app }) });
  if (new RegExp(`^(?:it|this|(?:this|the current|the front|that) (?:${NOUN})|the (?:one|${NOUN}) (?:i'm on|in front|i'm looking at))$`).test(t)) return got({ self: true, kind: kindOf(new RegExp(`(${NOUN})`).exec(t.replace(/^the one.*/, ""))?.[1]) });
  const cut = EXCEPT.exec(t), what = cut ? t.slice(0, cut.index).trim() : t, but = cut ? t.slice(cut.index + cut[0].length) : null;
  const all = new RegExp(`^(?:(?:all|every|each|any)(?: of)?(?: (?:the|my|these|those|them))?( other| remaining)?(?: open)?(?: (${NOUN}))?( else)?|(?:the |all the |all )?(others?|rest|remaining)(?: of (?:the|my|them)(?: (${NOUN}))?)?(?: (${NOUN}))?|(every(?:thing|one)|all)( else)?|(?:the|my) (${NOUN}))$`).exec(what);
  if (all) {
    const kind = kindOf(all[2] ?? all[5] ?? all[6] ?? all[9]), others = !!(all[1] || all[3] || all[4] || all[8]);
    // "Close the tab" and nothing more is said of the one in front elsewhere (in-front.js); "the Finder window" is the only one there is.
    if (all[9] && !/s$/.test(all[9])) return app && !but ? got({ self: true, sole: true, kind }) : null;
    if (all[9] && !but && !app) return null;
    if (/^others?$/.test(all[4] ?? "") && /^other$/.test(all[4]) && !all[5] && !all[6]) return null;
    if (!but) return got({ ...(others ? { others: true } : { all: true }), kind });
    const x = target(but);
    if (!x || x.app || x.except || x.all || x.others) return null;
    return got({ all: true, except: x.self ? [] : x.names, ...(x.self && { self: true }), kind: kind ?? x.kind });
  }
  if (but) return null;
  const every = new RegExp(`^(?:all|every|each)(?: of)?(?: the| my)? (.+?) (${NOUN})$`).exec(t), n = names(every ? `${every[1]} ${every[2]}` : t);
  return n && got({ ...n, ...(every && n.names.length === 1 && { many: true }) });
}

const same = (a, b) => a.replace(/^the /, "") === b.replace(/^the /, "");
const without = (list, gone) => list.filter((n) => !gone.some((g) => same(n, g)));
const REST = (w) => w && !w.names && (w.others || w.all) && !w.except;

/** The parts of a sentence, each with its own verb, or a list that goes on. */
function clauses(text) {
  const verb = new RegExp(`\\s+(?:and|but)\\s+(?=(?:then |also |please |after that |to )*(?:${VERB}|only|just)\\b)`, "g");
  return text.replace(/\b(no|sorry|oh),? (wait|no|sorry)\b,?/g, " , $1 $2 , ").replace(/(^|[,.;]\s*)(no|wait|actually|sorry|i mean|i meant)\s+(?=\S)(?!wait|no\b|sorry)/g, "$1$2, ")
    .replace(verb, " ; ").split(/\s*(?:[,;:]|\.(?=\s|$)|[!?…]|\s-\s|\bthen\b)\s*/).map(clean).filter(Boolean);
}

/** Other ways to say the same, in the words the rest of this file knows. */
const OTHER_WORDS = [
  [/\b(the|my|and|or|except|but|not|close|only),\s+(?!no\b|wait\b|sorry\b)/g, "$1 "], // "the, uh, garden tab"
  [/\b(every|each) single\b/g, "$1"], [/\b(?:both|the two|the three|these two|those two)(?: of)? (?:the )?(?=\S+.* and )/g, "the "],
  [/\bthe (tabs|pages|windows|documents|files) (?:called |named )?(\S+ and \S+)(?=$|[,.;])/, "the $2 $1"],
  [/\s+(?:that|which) (?:are not|aren't|is not|isn't)\s+/g, " except "],
  [/^i (only |just )?(?:want|need|would like|'d like) to (only |just )?(keep|leave)\b/, (_, a, b, verb) => `${a || b ? "only " : ""}${verb}`],
  [/(^|[,.;]\s*)([^,.;]+(?:, [^,.;]+)*?) (?:can|should|may|must|have to|has to) (?:all |both )?(?:go|be closed|be shut)(?: now)?(?=$|[,.;])/, "$1close $2"],
  [new RegExp(`^(?:in|on) (?:the |my )?(${APP})(?: app)?,? (.+)$`), (all, app, rest) => (new RegExp(`^(?:please |then )*(?:${CLOSE}|keep|${RELOAD}) `).test(rest) ? rest.replace(/^([^,.;]+?)(?=$|[,.;]|\s+(?:except|but|apart|besides|other than)\b)/, `$1 in ${app}`) : all)],
];

/** @returns {{ steps: object[], bare: boolean } | null} `bare`: no word such as "tab" was said, so the names decide what is meant. */
export function whichWords(said) {
  const said0 = heardNames(plainSpeech(String(said ?? ""))).toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim(), text = OTHER_WORDS.reduce((s, [re, to]) => s.replace(re, to), said0.replace(/[.!?]+$/, ""));
  if (!text || text.length > 220 || /["“]/.test(text)) return null;
  const steps = [];
  let keep = null, spare = null, about = null, list = null, turned = false, open = false;
  const last = () => steps.at(-1);
  const push = (doing, w) => { const s = { do: doing, ...w }; steps.push(s); list = s.names ?? s.except ?? null; open = false; turned = false; return s; };
  for (const c of clauses(text)) {
    let m;
    if (TURN.test(c)) { if (!last() && !keep) { if (c === "sorry" || c === "wait" || c === "actually") continue; return null; } turned = true; continue; }
    if (/^(?:nothing else|and nothing else|that's (?:all|it)|only (?:that|those)|thanks|thank you|please|okay|ok|jarvis|hey jarvis)$/.test(c)) continue;
    if ((m = new RegExp(`^(?:(?:only|just) )?(?:${CLOSE}) (.+?)$`).exec(c) ?? /^(?:i want|i'd like|i would like) (.+?) (?:gone|closed|shut)$/.exec(c))) {
      const of = turned ? null : /^(.+?) instead of (.+)$/.exec(m[1]), old = of && target(of[2]), w = /^(?:it|them|these|those|both)$/.test(m[1]) && about ? about : target(of?.[1] ?? m[1]);
      if (of && !(old?.names && w?.names)) return null;
      if (old) spare = [...(spare ?? []), ...old.names];
      if (!w || (/^(?:it|this|that)$/.test(m[1]) && !about && !steps.length)) return null;
      if (turned && last()) steps.pop();
      if (keep) { if (!REST(w)) { if (!w.names) return null; push("close", w).spare = keep.names ?? null; if (!last().spare) return null; } else push("close", { all: true, except: keep.names ?? [], ...(keep.self && { self: true }), kind: w.kind ?? keep.kind, ...((w.app ?? keep.app) && { app: w.app ?? keep.app }) }); keep = null; continue; }
      push("close", w);
      if (spare) { if (!w.names) return null; last().spare = spare; spare = null; }
      about = null;
      continue;
    }
    if ((m = new RegExp(`^(${KEEP}) (.+?)(?: open| alone| there| as (?:it|they) (?:is|are)| where (?:it|they) (?:is|are))?$`).exec(c))) {
      const w = target(m[2]), only = /only|just/.test(m[1]) || /^(?:only|just) /.test(m[2]);
      if (!w || w.except) return null;
      if (REST(w)) { if (!last() || last().do !== "close" || turned) return null; continue; } // "… keep the rest"
      const s = last();
      if (s?.do === "close") {
        if (w.self) { if (!s.all && !s.others) return null; s.self = true; turned = false; continue; }
        if (!w.names) return null;
        if (s.names) { const left = without(s.names, w.names); if (left.length < s.names.length) { if (!turned || !left.length) return null; s.names = left; } else if (turned) return null; else s.spare = [...(s.spare ?? []), ...w.names]; list = s.spare ?? null; }
        else { if (s.others) { delete s.others; s.all = true; s.self = true; } s.except = [...(s.except ?? []), ...w.names]; list = s.except; }
        turned = false;
        continue;
      }
      if (s || keep || w.all || w.others) return null;
      keep = { ...w, only }; list = keep.names ?? null;
      continue;
    }
    if ((m = new RegExp(`^(?:${NOT}) (?:(?:${CLOSE}) )?(.+)$`).exec(c))) {
      const w = target(m[1]), s = last();
      if (!w?.names) return null;
      if (!s) { if (keep) return null; spare = [...(spare ?? []), ...w.names]; list = null; open = true; continue; }
      if (s.do !== "close") return null;
      if (s.names) {
        const left = without(s.names, w.names);
        if (left.length < s.names.length) { if (!left.length || !(turned || s.turned)) return null; s.names = left; }
        s.spare = [...(s.spare ?? []), ...w.names]; list = null; turned = false;
      } else { if (s.others) { delete s.others; s.all = true; s.self = true; } s.except = [...(s.except ?? []), ...w.names]; list = s.except; turned = false; }
      continue;
    }
    if ((m = new RegExp(`^(?:${RELOAD}) (.+)$`).exec(c) ?? /^load (.+?) again$/.exec(c) ?? /^(?:reload|refresh)()$/.exec(c))) {
      if (turned) return null;
      const w = !m[1] ? { self: true, kind: "tab" } : /^(?:it|them)$/.test(m[1]) && about ? about : target(m[1]);
      if (!w || (w.kind && w.kind !== "tab")) return null;
      if (about && w === about && about.names?.length === 1) push("show", about), push("reload", { self: true, kind: "tab" }); else push("reload", w);
      about = null;
      continue;
    }
    if ((m = new RegExp(`^(?:${SHOW}) (.+)$`).exec(c))) {
      const w = target(m[1]);
      if (w?.names?.length !== 1 || w.many || w.kind !== "tab" || turned) return null; // "open the garden page" may be a page that is not open yet
      if (!/\btab\b/.test(c)) return null; // "go to the home page"
      push("show", w);
      continue;
    }
    if ((m = /^(?:i don't need|i do not need|i no longer need|i'm done with|i am done with|i'm finished with) (.+?)(?: any ?more| any longer)?$/.exec(c))) { about = target(m[1]); if (!about || steps.length || keep) return null; list = null; continue; }
    // No verb: the right word for the wrong one, or one more name for the list.
    const w = target(c.replace(/\s+instead(?: of .+)?$/, "").replace(keep || last()?.spare ? /\s+(?:open|alone)$/ : /$^/, "")), s = last();
    if (!w) return null;
    if (open && spare && !s && /^(?:only|just) /.test(c)) { if (!w.names) return null; push("close", w).spare = spare; spare = null; continue; }
    if (turned && s && s.do !== "reopen") {
      const of = /\sinstead of (?:the )?(.+)$/.exec(c)?.[1], old = of && target(of)?.names;
      if (s.names && w.names) {
        if (old) { if (without(s.names, old).length === s.names.length) return null; s.names = [...without(s.names, old), ...w.names]; }
        else if (s.names.length > 1 && w.names.length < s.names.length) return null; // which of them was wrong?
        else s.names = w.names;
      } else if (s.names || s.self || s.others || s.all) { steps.pop(); steps.push({ do: s.do, ...w, kind: w.kind ?? s.kind, ...((w.app ?? s.app) && { app: w.app ?? s.app }) }); }
      Object.assign(last(), { turned: true, kind: w.kind ?? s.kind }); list = last().names ?? null; turned = false;
      continue;
    }
    if (list && w.names && !/^(?:only|just) /.test(c)) { list.push(...w.names); const o = s ?? keep; o.kind ??= w.kind; if (o.many) delete o.many; continue; }
    if (!s && !keep && !about && w.names && w.kind === "tab") { about = w; continue; } // "Recipes tab: reload it"
    return null;
  }
  if (turned || spare || about) return null;
  if (keep) { if (!keep.only || steps.length) return null; const { only, names: kept, self, ...rest } = keep; push("close", { all: true, except: kept ?? [], ...(self && { self }), ...rest }); }
  if (!steps.length || steps.length > 6) return null;
  for (const s of steps) { delete s.turned; if (s.spare && s.names && s.spare.some((n) => s.names.some((x) => same(n, x)))) return null; if (s.names) s.names = [...new Set(s.names)]; if (!s.kind) delete s.kind; if (!s.spare?.length) delete s.spare; }
  const kind = steps.find((s) => s.kind)?.kind, app = steps.find((s) => s.app)?.app;
  const bare = !kind && !app;
  if (bare && steps.some((s) => !s.names && !s.except?.length)) return null; // "close everything": the apps are meant, or nobody knows
  if (bare && steps.every((s) => [...(s.names ?? []), ...(s.except ?? [])].some((n) => APPS[n]))) return null; // "close Safari": the app
  return { steps: steps.map((s) => ({ ...s, ...(!s.kind && kind && { kind }) })), bare };
}
