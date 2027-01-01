// Calendar, reminders, notes and a few lookups said in one plain sentence: "add Test tomorrow at 3", "move it to 4", "make it daily",
// "remind me to test at 6", "mark it done", "define serendipity". An hour without am or pm is the likely one: 1 to 7 is the afternoon.
import { subject } from "./subject.js";

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const bare = (s) => String(s).trim().replace(/^["“”']+|["“”']+$/g, "");
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const HOUR = "(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?";

/** "3", "3:30", "3 pm" -> "15:00", or null. */
const POINTS = /^(?:this|that|these|those|it|he|she|they|one|everything|something)$/i; // something on the screen, not a word

export function clock(h, m, half) {
  let hour = Number(h);
  if (!(hour >= 0 && hour < 24) || Number(m ?? 0) > 59 || (half && (hour < 1 || hour > 12))) return null;
  if (half) hour = hour % 12 + (/pm/i.test(half) ? 12 : 0); else if (hour >= 1 && hour <= 7) hour += 12;
  return `${pad(hour)}:${pad(Number(m ?? 0))}`;
}
const COUNT = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"], ONE = `(${COUNT.join("|")}|\\d{1,2})`;
const PAST = { "half past": 30, "quarter past": 15, "quarter to": 45 }, AFTER = { thirty: 30, fifteen: 15, "forty-five": 45, "forty five": 45 };
const hourOf = (w) => (COUNT.indexOf(w.toLowerCase()) + 1) || Number(w);
/** "at nine", "at half past nine", "at quarter to five", "at nine thirty" -> "at 9", "at 9:30", "at 4:45", "at 9:30". "At one of them" stays. */
export const hourInDigits = (t) => String(t)
  .replace(new RegExp(`\\bat (?:a )?(half past|quarter past|quarter to) ${ONE}\\b`, "gi"), (_, how, h) => { const min = PAST[how.toLowerCase()]; return `at ${min === 45 ? (hourOf(h) + 10) % 12 + 1 : hourOf(h)}:${min}`; })
  .replace(new RegExp(`\\bat (${COUNT.join("|")})(?: (thirty|fifteen|forty[- ]five))?(?: o'?clock)?(?=$|[,.!?]| (?:am|pm|on|today|tomorrow|tonight|in the|and)\\b)`, "gi"), (_, h, min) => `at ${hourOf(h)}${min ? `:${AFTER[min.toLowerCase()]}` : ""}`);

/** "today", "tomorrow", "friday" -> YYYY-MM-DD, or null. */
export function dayOf(word, now = new Date()) {
  const w = String(word ?? "today").toLowerCase().replace(/^on\s+/, ""), d = new Date(now), at = DAYS.indexOf(w);
  if (w === "tomorrow") d.setDate(d.getDate() + 1); else if (at >= 0) d.setDate(d.getDate() + ((at - d.getDay() + 7) % 7 || 7)); else if (w !== "today") return null;
  return iso(d);
}
const DAY = `(today|tomorrow|(?:on )?(?:${DAYS.join("|")}))`;
const EVENT = new RegExp(`^(?:add|create|schedule|put)(?: an? (?:event|appointment|meeting)(?: called)?)? (.+?)(?: (?:to|in|on) (?:my|the) calendar)?(?: for)?,? ${DAY} at ${HOUR}(?: (?:to|in|on) my calendar)?$`, "i");
const REMIND = new RegExp(`^(?:remind me to|(?:add|set|create|make) (?:a |an )?(?:new )?reminder (?:to|called|named|for|:)) (.+?)(?: (?:for )?${DAY})? at ${HOUR}(?: ${DAY})?$`, "i");
const MOVE = new RegExp(`^(?:move|change) (?:it|that|the event|that event) to ${HOUR}$`, "i");

/** "a dentist appointment" -> "Dentist appointment". A name in quotation marks stays as it is. */
const titleOf = (s) => { const t = bare(s), name = t === String(s).trim() ? t.replace(/^(?:a|an|the|my) (?=\S)/i, "") : t; return name[0].toUpperCase() + name.slice(1); };

/** The calls for one sentence about the day, or null. */
export function dayPlan(said, now = new Date()) {
  const t = hourInDigits(said);
  const call = (name, args) => [{ name, args }];
  let m;
  if (!/^(?:add|create|put|schedule) (?:a |an )?(?:new )?(?:reminder|alarm|timer|note|task|to-?do)\b/i.test(t) && (m = EVENT.exec(t))) {
    const day = dayOf(m[2], now), at = clock(m[3], m[4], m[5]);
    // "… for next Tuesday at, no wait, Wednesday at ten": words of the day or of a slip were the name of the event (1 Jan 2027). Then it is no plain sentence.
    if (/\b(?:no|wait|sorry|actually|calendar)\b|\b(?:next|this|coming|for|on|at)$/i.test(m[1])) return null;
    return day && at ? call("calendar", { action: "add", title: titleOf(m[1]), start: `${day} ${at}` }) : null;
  }
  const event = subject("event");
  if (event && (m = MOVE.exec(t))) { const at = clock(m[1], m[2], m[3]); return at ? call("calendar", { action: "change", title: event.title, from: event.day, start: `${event.day} ${at}` }) : null; }
  if (event && (m = /^make (?:it|that) (daily|weekly|monthly|yearly)$/i.exec(t))) return call("calendar", { action: "change", title: event.title, from: event.day, repeat: { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[m[1].toLowerCase()] });
  if ((m = /^delete (?:the |my )?(.+?) events?$/i.exec(t)) && !/^(?:all|every|these|those|this|that|next|last|calendar)\b/i.test(m[1])) return call("calendar", { action: "delete", title: bare(m[1]), from: iso(now) });
  if ((m = new RegExp(`^what(?:'s| is) on (?:(?:my|the) calendar )?${DAY}$`, "i").exec(t))) { const day = dayOf(m[1], now); return call("calendar", { action: "list", from: day, to: day }); }
  if ((m = REMIND.exec(t))) {
    const at = clock(m[3], m[4], m[5]);
    if (!at) return null;
    let day = m[2] ?? m[6] ? dayOf(m[2] ?? m[6], now) : iso(now);
    if (!(m[2] ?? m[6]) && at <= `${pad(now.getHours())}:${pad(now.getMinutes())}`) day = dayOf("tomorrow", now); // past already today
    return call("reminders", { action: "add", title: bare(m[1]), due_date: day, due_time: at });
  }
  const reminder = subject("reminder");
  if (reminder && /^(?:mark|tick) (?:it|that)(?: as)? (?:done|off|complete)$/i.test(t)) return call("reminders", { action: "complete", title: reminder });
  if ((m = /^(?:make|create) a (?:reminders? )?list called (.+)$/i.exec(t))) return call("reminders", { action: "make_list", list: bare(m[1]) });
  const note = subject("note");
  if (note && (m = /^add (.+) to (?:it|the note|that note)$/i.exec(t))) return call("notes", { add_to: note, text: bare(m[1]) });
  // "What does that" is the start of "what does that sign say" while it is still being spoken: only "mean" at the end makes it a word to look up.
  if ((m = /^(?:define|look up the word) ([\p{L}'-]+)$/iu.exec(t) ?? /^what does ([\p{L}'-]+) mean$/iu.exec(t)) && !POINTS.test(m[1])) return call("mac", { do: "lookup", word: m[1] });
  if ((m = /^(?:get |show |give me )?(walking |driving |transit )?directions from (.+) to (.+)$/i.exec(t))) return call("mac", { do: "route", from: bare(m[2]), to: bare(m[3]), by: (m[1] ?? "").trim().toLowerCase() });
  if ((m = /^run my (.+?) shortcut$/i.exec(t))) return call("shortcuts", { action: "run", name: bare(m[1]) });
  if ((m = /^do i have (?:the font )?([\p{L} ]+?)(?: font)?(?: installed)?$/iu.exec(t)) && /^[A-Z]/.test(m[1])) return call("mac", { do: "font", name: bare(m[1]) });
  return null;
}
