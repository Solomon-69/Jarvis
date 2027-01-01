// Instant actions: requests plain enough to need no model at all. "Open Notes", "add 12 and 44 in Calculator", "turn on
// dark mode", "volume 30", "make a note saying …", "search for …", "open Wi-Fi settings" are read by patterns here and
// run at once through the same tools, guards and events as a planned task (AgentRun), with a scripted planner in place
// of a model. They work with no brain connected. A request the patterns do not take whole goes to the brain as usual,
// and so does one whose first action fails, when a built-in brain is there to take over.
import { meaningOf } from "./sayings.js";
import { senseOf } from "./sayings-sense.js";
import { keepPlan, ruledPlan } from "./kept-rules.js";
import { parts } from "./live/split.js";
import { soundPlan } from "./sound-rules.js"; import { onshapeCall } from "../onshape/tool.js";
import { siteSearch, webPart } from "./live/sites.js";
import { doubtful } from "./instant-doubt.js"; import { settled } from "./settled.js"; import { onlySays, tellAside } from "./aside.js";
import { randomUUID } from "node:crypto";
import { AgentRun } from "./loop.js";
import { darwinApps } from "./early-apps.js";
import { plainWords } from "./plain-words.js"; import { closesItself, manyPlan } from "./many-apps.js"; import { heardNames, plainSpeech } from "./plain-speech.js";
import { clockAnswer, instantWords } from "./instant-words.js";
import { aboutAnswer } from "./about.js"; import { backToLevel } from "./levels.js";
import { followUp } from "./instant-follow.js";
import { macPlan } from "./instant-mac.js";
import { loosePlan } from "./instant-loose.js";
import { appsPlan } from "./instant-apps.js";
import { dayPlan } from "./instant-day.js";
import { setSubject, subject } from "./subject.js";
import { evaluate, spokenSum } from "./math.js";
import { hands } from "../hands.js";
import { inFront } from "./native-tools/in-front.js";
import { pressHeard, pressHere } from "./native-tools/press-here.js";
import { paneId } from "./native-tools/macsettings.js";
import { platform } from "../platform/index.js";
import { drawsElsewhere } from "../drawing/asked.js"; import { wantsDrawing } from "../drawing/words.js";
import { isOff } from "./switches.js";
import { InstantBrain } from "./instant-brain.js"; import { longIn } from "./long.js"; import { whichOn, whichPlan } from "./which/plan.js"; import { gamePlan, gamesOn } from "./games/plan.js"; import { deskOn, deskPlan } from "./desk/plan.js";

const installed = darwinApps();
const LEAD = /^(?:(?:oh|um|uh|so|well|alright|hey|hi|ok(?:ay)?|please|now|just|jarvis|java|skydive|can you|could you|would you|will you|i want you to|i'd like you to|go ahead and)[\s,]+)+/i;
const TRAIL = /(?:[\s,]+(?:please|for me|(?<!\bnot[\s,]+)now|(?<!\b(?:press|click|tap|hit|push|choose|select)(?: on)?(?: the)?[\s,"“]+no[\s,]+)(?:thanks|thank you)|right now))+$/i; // "press Not Now": the button, not "Not" (it pressed "New Note", 30 Dec 2026)
const APP_WORDS = /^(?:the\s+)?(.+?)(?:\s+app(?:lication)?)?$/i;
const BROWSER = /^(?:safari|google chrome|chrome|firefox|arc|brave browser|brave|microsoft edge|edge|browser|the browser|my browser)$/i;

const tidy = (s) => {
  let t = String(s).trim().replace(/[.!?。！？]+$/, "").trim();
  for (let i = 0; i < 3; i++) t = t.replace(LEAD, "").replace(TRAIL, "").trim();
  return t;
};
const call = (name, args) => ({ name, args });
const lowerCase = (s) => String(s).toLowerCase();
const appNamed = (words, find) => { const m = APP_WORDS.exec(words.trim()); return m ? find(m[1]) ?? find(words.trim()) : null; };
const browserNamed = (w, find) => (/^(?:the |my )?browser$/i.test(w) ? "browser" : /^chrome$/i.test(w) ? find("Google Chrome") : /^edge$/i.test(w) ? find("Microsoft Edge") : /^brave$/i.test(w) ? find("Brave Browser") : find(w));
// "A note with the three journeys and what they cost" (trains, 27 Dec 2026: these very words became the note) says what belongs in it; "saying" and "with the words" give the words.
const TOLD_OF = /\bnote\b.*?,? with (?:an? |the |some )?(?:[a-z]+ )?(?:check ?list|tick ?list|tick ?boxes|check ?boxes|to-?do list|shopping list|packing list)\b|\bnote\b.*?,? with (?:an?|one) (?:[a-z]+ )?(?:line|row|bullet(?: point)?|entry|point|sentence|heading|paragraph|list|summary|table|overview) (?:for|per|about|on|of|with|from)\b|\bnote\b.*?,? (?:that (?:says|tells|shows|explains|lists)|saying|telling|with|about|on) (?:who|what|how|when|where|which|why|whether|if)\b|\bnote\b.*?,? with (?!(?:the|these|this) (?:words?|text|sentence|line|title|name|heading)s?\b)(?:the|these|those|this|that|all|both|each|every|everything|our|my|your|his|her|their|its|it|them|what|how|when|where|who|which)\b/i;
const DOMAIN = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?$/i;

const calculator = (expr) => ({
  rounds: [[call("open_app", { app: "Calculator" })], [call("press_key", { app: "Calculator", key: "Escape", repeat: 2 }), call("type_text", { app: "Calculator", text: `${expr}=` })]],
  check: (texts) => {
    const v = evaluate(expr), seen = (texts.at(-1) ?? "").replace(/[\u200e\u200f\u2066-\u2069\s,]/g, "");
    if (v === null) return { ok: false };
    // The sum is exact either way. A Calculator that already showed this very result reports no change on the screen, which is no failure.
    return { ok: true, text: `${pretty(expr)} = ${v}${seen.includes(String(v).replace("-", "")) ? ", in Calculator" : ""}.` };
  },
});
/** "tell me what 45 plus 67 is", "what does 6 times 7 make", "quick sum: 14 times 3": the sum alone. Whether it is one says spokenSum. */
const sumIn = (s) => s.replace(/^(?:quick (?:sum|question)|(?:tell me|let me know|work out|calculate|find out)(?=\s+(?:what|how much)\b))[\s,:]+/i, "").replace(/^(?:what|how much)(?:'s| is| are| does| do)?\s+/i, "").replace(/\s+(?:is|are|makes?|equals?|comes? to|adds? up to)$/i, "");
const TELL = /,?\s*(?:and\s+)?(?:(?:tell|show|give|read)(?:\s+me)?|say|what is|what's)\s+(?:the\s+)?(?:answer|result|total)(?:\s+(?:shown|there|out loud|it shows))?$/i;
const pretty = (e) => e.split("=").reduce((a, part) => `(${a})${part}`).replace(/\*/g, " × ").replace(/\//g, " ÷ ").replace(/\+/g, " + ").replace(/([\d)])-/g, "$1 − ");
const done = (text) => () => ({ ok: true, text });
const last = (fallback) => (texts) => ({ ok: true, text: sentence(dateInWords(placeInWords((texts.at(-1) ?? "").replace(/^ok: a new note says “([^\n”]+)\n[\s\S]*$/, "ok: the note “$1” is made").split("\n")[0].replace(/^ok:\s*/, "")))) || fallback });
/** "Dentist on Wed 2027-01-06 10:00 to the calendar Home" as it is said: "… on Wednesday 6 January at 10:00". */
export const dateInWords = (t) => String(t).replace(/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?/g, (_, y, m, d, h, min) =>
  `${new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "")}${h ? ` at ${Number(h)}:${min}` : ""}`).replace(/^(Added “.+?” on .+?) to the calendar [^,.]+/i, "$1")
  .replace(/^added reminder "(.+?)"(?: due (\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d))? in list .*$/i, (_, what, y, m, d, h, min) => `Added the reminder “${what}”${y ? ` for ${new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "")} at ${Number(h)}:${min}` : ""}`);
/** "~/Desktop/Holiday Plans" as somebody says it: “Holiday Plans” on your desktop. Only a place at the end of what is said of one thing; lists stay. */
export const placeInWords = (t) => String(t).replace(/^((?:The folder|Made|Moved to|Unzipped to|Found) )~\/((?:[^/,:]+\/)*)([^/,:]+?)((?: (?:is made|was already there))?\.?)$/, (_, head, dirs, name, end) => {
  const in_ = dirs.split("/").filter(Boolean).at(-1); return `${head}“${name}” ${end.startsWith(" ") ? `${end.trim().replace(/\.$/, "")} ` : ""}${!in_ ? "in your home folder" : in_ === "Desktop" ? "on your desktop" : `in ${/^(?:Documents|Downloads|Pictures|Movies|Music)$/.test(in_) ? `your ${in_}` : `the folder “${in_}”`}`}.`;
});
const sentence = (s) => (s ? s[0].toUpperCase() + s.slice(1).replace(/\.?$/, ".") : "");

/** One request without "and": {rounds, check}, or null when it is not an instant action. */
function single(t, find, prev) {
  let m;
  // One small thing in the app in front: scroll, tabs, back, full screen.
  const small = inFront(t), at = siteSearch(t);
  if (at) return { rounds: [[call("open_app", { app: "browser", url: at.url })]], check: done(at.text), app: "browser" };
  if (small) return { rounds: [[call("in_front", small)]], check: last("Done.") };
  const day = dayPlan(t);
  if (day) return { rounds: [day], check: last("Done.") };
  const direct = macPlan(t, find);
  if (direct?.text) return { rounds: [], check: done(direct.text) };
  if (direct?.pane) { if (paneId(direct.pane)) return { rounds: [[call("mac_settings", { page: lowerCase(direct.pane) })]], check: done(`System Settings shows ${direct.pane}.`), app: "System Settings" }; }
  else if (direct) return { rounds: direct.calls.map((c) => [c]), check: last("Done."), app: direct.calls.find((c) => c.name === "open_app")?.args.app };
  // Sums, in Calculator when it is named or was just opened, else answered straight away.
  if ((m = /^(?:(?:what(?:'s| is| are)|calculate|compute|work out|do|how much is|type|enter)\s+)?(.+?)(?:\s+(?:in|on|using|with)\s+(?:the\s+)?calculator)?$/i.exec(t))) {
    const expr = spokenSum(m[1]) ?? spokenSum(sumIn(m[1]));
    if (expr) {
      const v = evaluate(expr);
      if (v === null) return null;
      return /calculator$/i.test(t) || prev === "Calculator" ? { ...calculator(expr), app: "Calculator" } : { rounds: [], check: done(`${pretty(expr)} = ${v}.`) };
    }
  }
  if ((m = /^(?:turn (?:on|off)|switch (?:to|on|off)|enable|disable|activate|use|go to|set (?:it |the mac |my mac )?to|change to|toggle)\s+(?:the\s+)?(dark|light)\s*(?:mode|appearance|theme)$/i.exec(t) ?? /^(?:make (?:it|the screen|my mac) )?(dark|light) mode$/i.exec(t))) {
    const off = /\b(off|disable)\b/i.test(t), want = m[1].toLowerCase();
    const mode = /^toggle/i.test(t) ? "toggle" : off ? (want === "dark" ? "light" : "dark") : want;
    return { rounds: [[call("system_appearance", { mode })]], check: last("Done.") };
  }
  if (/^(?:toggle|switch) (?:the )?appearance$/i.test(t)) return { rounds: [[call("system_appearance", { mode: "toggle" })]], check: last("Done.") };
  const level = backToLevel(t);
  if (level) return { rounds: [[level]], check: last("Done.") };
  const vol = (v) => ({ rounds: [[call("mac_settings", { volume: String(v) })]], check: last("Done.") });
  if ((m = /^(?:set |turn |change |put )?(?:the )?(?:sound )?volume (?:to |at )?(\d{1,3})\s*(?:%|per ?cent)?$/i.exec(t)) && Number(m[1]) <= 100) return vol(m[1]);
  // "your": Jarvis's own voice, not the sound of the Mac.
  if ((m = /^(?:turn|switch) (?:(off|on) your (?:sounds?|voice|speech)|your (?:sounds?|voice|speech) (off|on))(?: again)?$/i.exec(t))) return { rounds: [[call("change_settings", { speak_replies: /on/i.test(m[1] ?? m[2]) })]], check: last("Done.") };
  if (/^(?:turn (?:the )?(?:volume|sound) up|turn up (?:the )?(?:volume|sound)|(?:make it )?louder|volume up)$/i.test(t)) return vol("up");
  if (/^(?:turn (?:the )?(?:volume|sound) down|turn down (?:the )?(?:volume|sound)|(?:make it )?quieter|volume down)$/i.test(t)) return vol("down");
  if (/^(?:mute|mute (?:the |my )?(?:mac|sound|volume|computer)|turn (?:the )?sound off|turn off (?:the )?sound)$/i.test(t)) return vol("mute");
  if (/^(?:unmute|unmute (?:the |my )?(?:mac|sound|volume|computer)|turn (?:the )?sound on|turn on (?:the )?sound)$/i.test(t)) return vol("unmute");
  if ((m = /^(?:open|show|go to|bring up)(?: me)? (?:the |my )?(.+?) (?:settings?|preferences)(?: page| pane)?$/i.exec(t) ?? /^(?:open|go to) (?:system )?(?:settings|preferences)(?: app)?(?:,| and go to| to| at| on)? (?:the )?(.+)$/i.exec(t)) && !/^(?:system|mac|jarvis)$/i.test(m[1]) && paneId(m[1])) {
    return { rounds: [[call("mac_settings", { page: m[1].toLowerCase() })]], check: done(`System Settings shows ${m[1]}.`), app: "System Settings" };
  }
  // A switch in System Settings: "turn on play sound on startup in sound settings".
  if ((m = /^(?:turn|switch) (on|off) (?:the )?(.+) (?:in|on|under) (?:the )?(?:system )?(.+?) settings$/i.exec(t) ?? /^(?:in|on|under) (?:the )?(.+?) settings,?\s+(?:turn|switch) (on|off) (?:the )?(.+)$/i.exec(t))) {
    const [on, name, page] = /^(?:turn|switch)/i.test(t) ? [m[1], m[2], m[3]] : [m[2], m[3], m[1]];
    return { rounds: [[call("press_named", { page: page.toLowerCase(), name, on: on.toLowerCase() === "on" })]], check: last("Done."), app: "System Settings" };
  }
  // A control by its name: "click Save in Pages", "in Pages, press the Save button".
  if ((m = /^(?:click|press|tap|hit)(?: on)? (?:the )?["“]?(.+?)["”]?(?: (?:button|link|tab|checkbox))? (?:in|on|inside) (?:the )?(.+?)(?: app| window)?$/i.exec(t) ?? /^(?:in|on) (?:the )?(.+?)(?: app| window)?,?\s+(?:click|press|tap|hit)(?: on)? (?:the )?["“]?(.+?)["”]?(?: (?:button|link|tab|checkbox))?$/i.exec(t))) {
    const [name, where] = /^(?:click|press|tap|hit)/i.test(t) ? [m[1], m[2]] : [m[2], m[1]], app = appNamed(where, find);
    if (app && !/\b(?:key|enter|return|escape|space|first|second|third|last|next to|it|that|this|then)\b/i.test(name)) return { rounds: [[call("press_named", { app, name })]], check: last("Done."), app };
  }
  // A macOS pop-up: "press allow", "allow it", "say no to the pop-up".
  const pop = "(?:\\s+(?:it|that|this))?(?:\\s+(?:on|in|to|for)?\\s*(?:the|that|this)?\\s*(?:pop.?up|dialog|prompt|alert|request|question|message|warning|window))?";
  if ((m = new RegExp(`^(?:press|click|hit|tap|say|choose|answer)?\\s*["“]?(allow|yes|ok|okay|accept|don['’]?t allow|do not allow|deny|refuse|no|cancel)["”]?${pop}$`, "i").exec(t)) && !/^(?:yes|no|ok|okay|cancel)$/i.test(t)) {
    const w = m[1].toLowerCase(), button = /^(?:allow|yes|ok|okay|accept)$/.test(w) ? "yes" : "no";
    return { rounds: [[call("system_popup", { action: "press", button })]], check: last("Done.") };
  }
  if ((m = /^(?:press|click|hit|tap|choose) (allow|don['’]?t allow)\b.{0,90}\bpop.?up$/i.exec(t))) return { rounds: [[call("system_popup", { action: "press", button: /^allow/i.test(m[1]) ? "yes" : "no" })]], check: last("Done.") };
  if ((m = /^(?:open|launch|run|allow)\s+(?:the\s+)?(?:app\s+)?(.+?)(?:\s+app)?\s+(?:to open\s+)?anyway$/i.exec(t))) return { rounds: [[call("open_blocked_app", { app: m[1] })]], check: last("Done.") };
  const here = pressHere(t); // "click Save": in the app in front
  if (here) return { rounds: [[here]], check: last("Done.") };
  // The web: a search or an address, in the browser named or the usual one. "Search Safari for X" names the browser first.
  t = t.replace(/^(search|look) (?:in |on |through |up )?(safari|google chrome|chrome|firefox|arc|brave|microsoft edge|edge|google|the (?:web|internet)|online) for (.+)$/i, (_, v, where, what) => `search for ${what}${BROWSER.test(where) ? ` in ${where}` : ""}`);
  // A search that goes on ("… and open the best one") needs somebody to read the results.
  if (/^(?:search|google|look up)\b/i.test(t) && /[\s,]+(?:and|then|and then)\s+(?:open|click|tell|show|find|read|choose|pick|compare|summari[sz]e|download|give|make|write|save|connect|install|let)\b|\bthen(?: \w+)?$/i.test(t)) return null;
  if ((m = /^(?:search|google|look up|search the web|search online)(?: for)?\s+(.+?)(?:\s+(?:in|on|with|using)\s+(safari|chrome|google chrome|firefox|arc|brave|edge|microsoft edge|the browser))?$/i.exec(t)) && !/\b(?:notes|mail|finder|files?|folders?|messages|photos|calendar|app store|youtube|amazon)\b/i.test(m[1]) && !namesApp(m[1], find)) {
    const app = m[2] ? browserNamed(m[2], find) : BROWSER.test(prev ?? "") ? prev : "browser";
    return app ? { rounds: [[call("open_app", { app, search: m[1].replace(/^the web for /i, "") })]], check: done("Here is the search."), app } : null;
  }
  if ((m = /^(?:open|go to|visit|show me|load)\s+(\S+?)(?:\s+(?:in|on|with|using)\s+(safari|chrome|google chrome|firefox|arc|brave|edge|microsoft edge|the browser))?$/i.exec(t)) && DOMAIN.test(m[1])) {
    const app = m[2] ? browserNamed(m[2], find) : BROWSER.test(prev ?? "") ? prev : "browser";
    const url = /^https?:/i.test(m[1]) ? m[1] : `https://${m[1]}`;
    return app ? { rounds: [[call("open_app", { app, url })]], check: done("The page is open."), app } : null;
  }
  // Notes: a new note with the words as said.
  const note = /^(?:in (?:the )?notes(?: app)?,?\s+)?(?:make|create|write|add|take|start)(?: me)? (?:a |an |the )?(?:new |quick )?note(?: in (?:the )?notes(?: app)?)?(?: (?:that says|saying|called|with|that reads|to say)(?:\s*[:,])?|\s*[:,])\s*(.+)$/i.exec(t)
    ?? /^in (?:the )?notes(?: app)?,?\s+(?:write|type|add)(?:\s*[:,])?\s+(.+)$/i.exec(t) ?? (prev === "Notes" ? /^(?:write|type|add|make a (?:new )?note(?: that says| saying)?)(?:\s*[:,])?\s+(.+)$/i.exec(t) : null);
  if (note && find("Notes")) {
    if (TOLD_OF.test(t)) return null;
    // "called X with the words Y": X is its first line, Y what it says.
    const parts = /\bnote[^,]*? (?:called|named|titled) /i.test(t) && /^(.{2,60}?),? (?:with(?: the (?:words?|text))?|(?:and )?(?:that says|saying)) (.+)$/i.exec(note[1]);
    const text = parts ? `${parts[1]}\n${parts[2]}` : note[1].replace(/^["“](.*)["”]$/, "$1");
    return { rounds: [[call("new_note", { text })]], check: last("The note is made."), app: "Notes" };
  }
  if ((m = /^(?:remind me to|add a reminder to|create a reminder to|set a reminder to)\s+(.+?)(?:\s+(today|tomorrow))?(?:\s+at\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2}))?(?:\s+(today|tomorrow))?$/i.exec(t)) && !/\b(?:on|next|every|in \d+|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\b(?:at|today|tomorrow|tonight) \S+(?: \S+)?$/i.test(m[1])) {
    const due = m[2] ?? m[4];
    return { rounds: [[call("reminders", { action: "add", title: m[1], ...((due || m[3]) && { due_date: (due ?? "today").toLowerCase() }), ...(m[3] && { due_time: m[3] }) })]], check: last("The reminder is added.") };
  }
  if ((m = /^(?:go back to|get back to|take me (?:back )?to|bring (?:up|back)|switch (?:back |over )?to|go to|return to|back to)\s+(.+)$/i.exec(t))) {
    const app = BROWSER.test(m[1]) ? browserNamed(m[1], find) : appNamed(m[1], find);
    if (app) return { rounds: [[call("open_app", { app })]], check: done(`${app === "browser" ? "The browser" : app} is in front.`), app };
  }
  if ((m = /^(?:open|launch|start|open up|start up)\s+(.+)$/i.exec(t))) {
    const names = m[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map((w) => (BROWSER.test(w) ? browserNamed(w, find) : appNamed(w, find)));
    if (names.length && names.every(Boolean)) return { rounds: [names.map((app) => call("open_app", { app }))], check: done(`${list(names.map((n) => (n === "browser" ? "The browser" : n)))} ${names.length > 1 ? "are" : "is"} open.`), app: names.at(-1) };
  }
  if ((m = /^(?:quit|close|exit)\s+(.+)$/i.exec(t)) && !/\b(window|tab|tabs|windows|everything|all)\b/i.test(m[1])) {
    const names = m[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map((w) => appNamed(w, find));
    if (names.length && names.every(Boolean)) return names.includes("Finder") ? { rounds: [names.map((app) => call("quit_app", { app }))], check: done(`${list(names)} closed.`) } : { rounds: [[call("mac", { do: "close_all", only: names })]], check: last("Closed.") };
  }
  return null;
}
const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

// "Look up serendipity in the Dictionary app", "search for a jazz mix on Spotify": the place is an app, so it is not a search of the web.
const namesApp = (words, find) => {
  const at = /\b(?:in|on|with|using)\s+(?:the\s+|my\s+)?([^,]{2,40}?)(\s+app)?$/i.exec(words);
  return !!at && (!!at[2] || !!appNamed(at[1], find));
};

/** The plan for a whole instruction, one or several instant actions joined by "and" / "then", or null. */
/** Short orders that are plain already, said with a reason behind them: "go back, I clicked the wrong thing". */
const PLAIN_DEEDS = /^(?:turn it (?:up|down)(?: a bit)?|mute it|zoom in|zoom out|go back|pause it|lock it)$/i;
const TURNS = { "turn it up": "turn the volume up", "turn it down": "turn the volume down", "turn it up a bit": "turn the volume up", "turn it down a bit": "turn the volume down", "mute it": "mute", "lock it": "lock my Mac" };
const IN_BROWSER = /\b(?:in|on|with|using) (?:safari|(?:google )?chrome|firefox|edge|arc|brave)\b/i;

// "press sign up, no, not now": the second one is meant. Without a comma or a pause "no" may belong to the name ("press Say No").
const TOOK_BACK = /^((?:(?:please|now|just|and|then)[\s,]+)*(?:click|press|tap|hit|push|choose|select)(?: on)?)\s+(?!no\b)([^,.;]{2,40})[,.;]\s*(?:(?:no|nope|sorry|wait|actually|rather|i mean(?:t)?)\b[\s,.]*)+(?:(?:please )?(?:click|press|tap|hit|push|choose|select)(?: on)?\s+)?(?!(?:thanks|thank you|don['’]?t|do not|stop|leave|never|cancel that)\b)([^,.;]{2,40})[.!]*$/i;
const corrected = (t) => t.replace(TOOK_BACK, "$1 $3");
/** "Press no, thank you", "click No Thanks": the button of that name, not "no" and a word of thanks. */
const NO_THANKS = /^(?:(?:please|just)[\s,]+)*(?:click|press|tap|hit|push|choose|select)(?: on)?(?: the)?[\s,"“]+(no,? (?:thanks|thank you))["”]?(?: button)?(?:[\s,]+(?:please|for me))*[.!]*$/i;
const NUDGE = /^(?:move|shift|push|nudge)\b.*\b(?:a (?:little|tiny)? ?bit|a little|slightly)\b/i;
/** "Remind me to um water the cactus tomorrow at uh half past nine" without the um and the uh; words to be written exactly stay. */
export const unhemmed = (t) => (/["“”]|^\W*(?:type|write|say|spell|search|google)\b/i.test(t) ? t : t.replace(/(?<=\S)[\s,]+(?:u+h+m*|u+m+|erm+)\b(?:,(?=\s))?/gi, ""));
export function instantPlan(said, options = {}) {
  const instruction = typeof said === "string" ? corrected(heardNames(plainSpeech(settled(unhemmed(said))))) : said, thanks = (options.os ?? platform.name) === "darwin" && NO_THANKS.exec(String(instruction ?? ""));
  if (thanks) return { rounds: [[call("press_here", { name: thanks[1].replace(",", "").toLowerCase() })]], check: last("Done.") };
  if (drawsElsewhere(instruction) && !wantsDrawing(instruction)) return null; // "open Notes and draw a cat": there, not on Jarvis's own board
  if (NUDGE.test(String(instruction ?? ""))) return null; // a few points, not the left half of the screen
  const inBrowser = IN_BROWSER.test(String(instruction ?? "")) && (options.os ?? platform.name) === "darwin" ? meaningOf(instruction, { find: options.find ?? installed }) : null;
  if (inBrowser?.plan) return { rounds: [inBrowser.plan], check: last("Done.") }; // "geoguessr in Safari": once read as a file of that name
  const exact = planOf(instruction, options);
  if (exact) return doubtful(exact) ? null : exact;
  const plain = plainWords(instruction), found = plain && plain !== instruction ? planOf(plain, options) : null;
  if (found) return doubtful(found) ? null : found;
  const meant = (options.os ?? platform.name) === "darwin" ? meaningOf(instruction, { find: options.find ?? installed }) : null;
  if (meant?.plan) return { rounds: [meant.plan], check: last("Done.") };
  const wish = meant && planOf(meant, options);
  if (wish) return wish;
  const loose = (options.os ?? platform.name) === "darwin" ? loosePlan(instruction) : null;
  if (loose) return loose.args.page ? { rounds: [[loose]], check: done(`System Settings shows ${loose.args.page}.`), app: "System Settings" } : { rounds: [[loose]], check: last("Done.") };
  if ((options.os ?? platform.name) === "darwin" && typeof instruction === "string") {
    const sense = senseOf(instruction, (c) => { const m = meaningOf(c, { find: options.find ?? installed }), own = PLAIN_DEEDS.exec(c.trim())?.[0].toLowerCase(); return typeof m === "string" ? m : own ? TURNS[own] ?? own : null; });
    const deed = sense && (meaningOf(sense, { find: () => null }) ?? sense);
    if (deed?.plan) return { rounds: [deed.plan], check: last("Done.") };
    const known = deed && planOf(deed, options);
    if (known) return known;
  }
  const heard = (options.os ?? platform.name) === "darwin" && typeof instruction === "string" ? pressHeard(/\bnot now\b/i.test(instruction) ? tidy(instruction) : plain || instruction) : null;
  return heard ? { rounds: [[heard]], check: last("Done.") } : null;
}

/** A "now" at the end: a filler word, or the end of the name ("Buy Now"). Which of the two, the names on the screen tell (press-here.js). */
const URGENT = /(?<!\bnot )\bnow\W*(?:(?:please|for me)\W*)?$/i;
function planOf(instruction, { owner, find = installed, os = platform.name } = {}) {
  if (os !== "darwin" || typeof instruction !== "string" || instruction.length > 400 || /[\n]/.test(instruction)) return null;
  const t = tidy(tidy(instruction).replace(TELL, "").replace(/^in (?:the )?(?:calculator)(?: app)?,?\s+(.+)$/i, "$1 in Calculator"));
  if (!t) return null;
  const model = onshapeCall(instruction) ?? (closesItself(instruction) ? call("mac", { do: "leave" }) : null);
  if (model) return { rounds: [[model]], check: model.name === "mac" ? done("Goodbye.") : last("Done.") };
  const many = manyPlan(instruction, find);
  if (many) return { rounds: [[many]], check: last("Done."), many: true };
  const apps = appsPlan(t, find, owner);
  if (apps) return { rounds: apps.calls.map((c) => [c]), check: last("Done."), app: apps.app };
  const clock = clockAnswer(t) ?? aboutAnswer(instruction);
  if (clock) return { rounds: [], check: done(clock) };
  const other = instantWords(followUp(t, "", subject("app")), find);
  const whole = single(other, find), pressed = whole?.rounds?.[0]?.[0];
  if (pressed?.name === "press_here" && URGENT.test(instruction)) pressed.args.now = true;
  if (whole) return whole;
  const parts = other.split(/\s*(?:,\s*)?\b(?:and then|then|and)\b\s*|\s*,\s*(?=(?:open|turn|set|write|type|search|go|make|add|mute)\b)/i).filter(Boolean);
  // A comma or "and" inside what the user dictates belongs to the words: only the first join is tried when the rest is free text.
  for (const pieces of [parts, firstSplit(other)]) {
    if (pieces.length < 2 || pieces.length > 5) continue;
    const plans = [];
    let prev;
    let before = "";
    for (const p of pieces) {
      const words = followUp(tidy(p), before, prev), x = single(instantWords(words, find), find, prev);
      if (!x) break;
      plans.push(x); prev = x.app ?? prev; before = words;
    }
    if (plans.length !== pieces.length) continue;
    // "open Calculator and add 12 and 44": the later plan opens the app itself.
    const kept = plans.filter((x, i) => !(x.app && x.rounds.length === 1 && x.rounds[0].length === 1 && x.rounds[0][0].name === "open_app" && !x.rounds[0][0].args.url && !x.rounds[0][0].args.search && plans[i + 1]?.app === x.app));
    return join(kept);
  }
  return null;
}
const firstSplit = (t) => { const m = /^(.+?)\s*(?:,\s*)?\b(?:and then|then|and)\b\s*(.+)$/i.exec(t); return m ? [m[1], m[2]] : [t]; };

function join(plans) {
  if (plans.length === 1) return plans[0];
  return {
    rounds: plans.flatMap((p) => p.rounds), app: plans.at(-1).app,
    check: (texts) => {
      let at = 0;
      const said = [];
      for (const p of plans) {
        const n = p.rounds.reduce((k, r) => k + r.length, 0), r = p.check(texts.slice(at, at + n));
        if (!r.ok) return r;
        said.push(r.text);
        at += n;
      }
      return { ok: true, text: said.join(" ") };
    },
  };
}

/**
 * A plain action asked for while another task goes on ("turn the volume down", "open Notes"): it runs beside that task, which carries on
 * untouched, so the user can keep talking. Returns true when it did. Its steps show; its answer does not, as the task's own will.
 */
export function besideRun(runs, text, context) {
  if (off(runs) || pointed(context)) return false;
  const plan = soundPlan(text, { can: alone(runs) }) ?? instantPlan(text, { owner: runs.rt.cfg?.agent?.github });
  if (!plan) return false;
  const { rt } = runs;
  if (plan.app && plan.app !== "browser") setSubject({ app: plan.app });
  const run = new AgentRun({ id: randomUUID(), instruction: text, brain: new InstantBrain(plan, { log: (s) => rt.log?.(s) }), rt, context, agent: "Jarvis", verify: false,
    emit: (e) => { if (e.type === "step") runs.publish(e); else if (e.type === "final") { rt.log?.(`beside the task: ${e.text}`); if (onlySays(plan) && runs.active) tellAside(runs, runs.active, text, e.text); } } });
  run.closed = run.start().catch((e) => rt.log?.(`beside the task: ${e.message}`)).then(() => run.release());
  return true;
}

/** "Go on Wikipedia", with a rule for it: opened by its name, although nobody would guess the words for an address. */
const visitPlan = (rules, said) => (rules?.length === 1 && String(said).split(" ").length <= 8 && !/\b(?:and|then|for|search|find)\b|,/i.test(said) ? instantPlan(`open ${rules[0].place}`) ?? instantPlan(`open ${rules[0].key}`) : null);

/** "Open Hacker News", "go on Wikipedia": the same address as when it is spoken, and no thinking. An installed app of that name comes first. */
export function openPlan(said, options) {
  const plan = instantPlan(said, options), first = plan?.rounds?.[0]?.[0], web = first && first.args?.app !== "browser" ? null : webPart(said);
  if (!web || web.ends || web.calls.length > 1 || web.calls[0].name !== "web_go") return plan;
  const { url } = web.calls[0].args, site = instantPlan(`open ${new URL(url).host}`, options), call = site?.rounds?.[0]?.[0];
  return call?.args?.app === "browser" ? { ...site, rounds: [[{ ...call, args: { ...call.args, url } }]] } : plan;
}

/** Starts the instruction as an instant action, or returns null when it needs a brain (RunManager.start). */
const off = (runs) => runs.brains.planner || runs.rt.cfg?.agent?.instant === false || isOff("OPENSKYDIVE_INSTANT");

/** Did the user point at something on the screen? The bar's own settings ({ shots: false, mode }) are no mark. */
export const pointed = (context) => !!(context?.point?.marks?.length || context?.point?.batch || context?.point?.taken);

/** "Open Font Book, never mind": all of it was taken back, so there is nothing to do. (A song may be called "Never Mind": only after a pause.) */
export const backPlan = (said) => { const p = parts(said); return p.back && !p.parts.length && /\S\s*[,.;…!]\s+\S/.test(String(said)) ? { rounds: [], check: done("All right.") } : null; };

/** Is a voice take a request this file can run? Then nobody has to ask a model whether it was meant for the app. */
/** Can Jarvis do these words without an AI? */
export const alone = (runs) => (words) => !!instantPlan(words, { owner: runs.rt.cfg?.agent?.github });
export const readsAsRequest = (runs, text) => !off(runs) && !!(backPlan(text) ?? soundPlan(text) ?? keepPlan(text)) || !off(runs) && (!!instantPlan(text, { owner: runs.rt.cfg?.agent?.github }) || (whichOn(runs) && whichPlan(text)?.bare === false) || (deskOn(runs) && !!deskPlan(text)));

/** Tabs, windows and documents by their names come before the patterns that take "close Weather" for the app. */
const withWhich = (runs, said, plain) => (whichOn(runs) ? whichPlan(said, plain) : null) ?? plain ?? (deskOn(runs) ? deskPlan(said) : null);

export function startInstant(runs, instruction, { context, thread, speak, settings, shortcutOnly, missingPermissions, after, plan: given }) {
  const { rt } = runs;
  // Off by config (agent.instant: false) or for tests that script the planner themselves (test/run.js).
  if (off(runs)) return null;
  const prev = runs.active;
  const plan = given ?? backPlan(instruction) ?? soundPlan(instruction, { can: alone(runs) }) ?? keepPlan(instruction) ?? (gamesOn(runs) ? gamePlan(instruction) : null) ?? ruledPlan(withWhich(runs, instruction, openPlan(instruction, { owner: rt.cfg?.agent?.github })) ?? visitPlan(context?.rules, instruction), context?.rules);
  if (!plan) return null;
  if (prev && !prev.result) prev.stop();
  hands.grace();
  if (plan.app && plan.app !== "browser") setSubject({ app: plan.app });
  const t = runs.threads.pick(thread);
  const next = () => { const p = runs.provider(undefined, settings); return p.realtime || !runs.reach.usable(p) ? null : runs.brain(p, settings); };
  const brain = new InstantBrain(plan, { next, leave: () => !runs.offline?.on && !!runs.channel?.delegates?.(settings) && !!runs.channel.attached?.(), log: (s) => rt.log?.(s) });
  const run = new AgentRun({
    id: randomUUID(), instruction, brain, rt, emit: (e) => { if (!brain.left || !["final", "text"].includes(e.type) && !(e.type === "status" && e.state !== "planning")) runs.publish(e); }, thread: t, context,
    agent: "Jarvis", verify: false, shortcutOnly, missingPermissions,
  });
  Object.assign(run, { provider: "instant", speak: !!speak, instant: true, long: longIn(plan) }); run.closed = run.start(Promise.all([prev?.closed, after])).then(() => {
    if (brain.left && !run.stopped && runs.active === run) return void runs.delegate(instruction, { id: run.id, context: { ...context, tried: brain.left }, thread: "same", settings, speak, after: Promise.resolve() });
    if (run.result?.text && !run.stopped) t.localNotes = [...(t.localNotes ?? []), `“${instruction}”: ${run.result.text}${(run.did ?? []).map((d) => ` (${d.steps.join("; ")})`).join("")}`].slice(-8); // "Which app did you just open?"
    try { runs.memory.remember(run); t.save(t); } catch { }
    run.release();
  });
  runs.runs.set(run.id, run);
  runs.active = run;
  rt.log?.(`instant ${run.id}: ${plan.rounds.length} rounds`);
  return run;
}
