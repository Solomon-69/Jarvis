// macOS Calendar tool: list the events between two days or add one, through Apple Events, without opening Calendar on screen.
import { eventsBetween } from "./calendar-days.js";
import { randomUUID } from "node:crypto";
import { exec, jxa } from "./sh.js";

export const CALENDAR_HELP = "Apple Calendar: list events, add one (repeating too), change the time of one or delete by exact title (from: the first day to look at), in one call.";
export const CALENDAR_PROPERTIES = {
  action: { type: "string", enum: ["list", "add", "change", "delete"] },
  from: { type: "string", description: "list: first day, YYYY-MM-DD" },
  to: { type: "string", description: "list: last day" },
  title: { type: "string" },
  start: { type: "string", description: "YYYY-MM-DD HH:MM, or YYYY-MM-DD for the whole day" },
  end: { type: "string", description: "else one hour later" },
  alert_minutes: { type: "number", description: "an alert so long before" },
  repeat: { type: "string", enum: ["day", "week", "month", "year"] },
  until: { type: "string", description: "repeat: last day" },
  except: { type: "array", items: { type: "string" }, description: "repeat: days left out" },
  location: { type: "string" },
  notes: { type: "string" },
  calendar: { type: "string", description: "only when the user names one" },
};

const RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?$/;
function when(s) {
  const m = RE.exec(String(s ?? "").trim());
  if (!m) throw new Error(`"${s}" is not a date such as 2026-12-25 or 2026-12-25 14:30`);
  return { at: new Date(+m[1], m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)), timed: m[4] !== undefined };
}
const pad = (n) => String(n).padStart(2, "0");
const show = (d, allDay) => `${d.toLocaleDateString("en-GB", { weekday: "short" })} ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}${allDay ? "" : ` ${pad(d.getHours())}:${pad(d.getMinutes())}`}`;

export async function runCalendar(args = {}, { run = exec } = {}) {
  try {
    if (args.action === "list") return await list(args, run);
    if (args.action === "add") return await add(args, run);
    if (args.action === "change" || args.action === "delete") return await alter(args, run);
  } catch (e) { return { text: `error: ${e.message}` }; }
  return { text: "error: action must be list, add, change or delete" };
}

async function list({ from, to }, run) {
  const a = when(from).at, b = when(to || from).at;
  const until = +new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1), out = await eventsBetween(+a, until, (js) => jxa(js, 40000, run));
  if (!out.length) return { text: `ok: nothing in Calendar from ${show(a, true)} to ${show(b, true)}` };
  return { text: `ok: ${out.length} events\n${out.map((e) => `- ${show(new Date(e.start), e.day)}${e.day ? "" : ` to ${pad(new Date(e.end).getHours())}:${pad(new Date(e.end).getMinutes())}`}: ${e.title} (${e.calendar}${e.repeats ? ", repeats" : ""})`).join("\n")}` };
}

/** Changes the one event with this exact title, or deletes every one, from the day `from` (today when left out) for a year. */
async function alter({ action, title, from, start, end, repeat, until, except, calendar }, run) {
  if (!String(title ?? "").trim()) return { text: "error: title is required" };
  const now = new Date(), a = from ? when(from).at : new Date(now.getFullYear(), now.getMonth(), now.getDate()), to = start ? when(start) : null;
  if (action === "change" && !to && !EVERY[repeat]) return { text: "error: change needs start or repeat" };
  if (to && !to.timed) return { text: "error: start needs a time" };
  const long = to && end ? +when(end).at - +to.at : 0, again = repeats({ repeat, until, except }, to ?? { at: a, timed: true });
  if (long < 0) return { text: "error: end must be after start" };
  const n = Number(await jxa(`const a = new Date(${+a}), b = new Date(${+a + 366 * 86_400_000}), C = Application("Calendar"); let n = 0;
    for (const c of C.calendars().filter((x) => x.writable()${calendar ? ` && x.name().toLowerCase() === ${JSON.stringify(String(calendar).toLowerCase())}` : ""})) {
      const hits = c.events.whose({ _and: [{ summary: ${JSON.stringify(String(title))} }, { startDate: { _greaterThan: new Date(+a - 1000) } }, { startDate: { _lessThan: b } }] })();
      for (const e of hits.reverse()) {
        n++;
        ${action === "delete" ? "if (e.recurrence()) e.recurrence = \"FREQ=DAILY;COUNT=1\"; C.delete(e);" /* of a repeating event only the first day went, the others stayed */ : `if (n > 1) break;${to ? ` const long = ${long || "e.endDate() - e.startDate()"}, at = new Date(${+to.at}); if (at > e.startDate()) { e.endDate = new Date(+at + long); e.startDate = at; } else { e.startDate = at; e.endDate = new Date(+at + long); }` : ""}${again ? ` e.recurrence = ${JSON.stringify(again.rule)};${again.skip.length ? ` e.excludedDates = [${again.skip.map((d) => `new Date(${+d})`).join(", ")}];` : ""}` : ""}`}
      }
    } String(n)`, 40000, run));
  if (!n) return { text: `error: no event called “${title}” from ${show(a, true)} on` };
  if (action === "delete") return { text: `ok: deleted ${n === 1 ? `the event “${title}”` : `${n} events called “${title}”`}` };
  return { text: `ok: “${title}” ${to ? `is on ${show(to.at)}${again?.words ?? ""} now` : `repeats${again.words.replace(/^,/, "")} now`}` };
}

const stamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
const day = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const ical = (s) => String(s).replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
const EVERY = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" };
/** {rule, skip, words} of a repeating event, null for one that does not repeat. The end is written in the clock of the Mac, as the event is. */
function repeats({ repeat, until, except }, a) {
  if (!repeat) return null;
  if (!EVERY[repeat]) throw new Error("repeat must be day, week, month or year");
  const last = until ? when(until).at : null;
  if (last && last < new Date(a.at.getFullYear(), a.at.getMonth(), a.at.getDate())) throw new Error("until must not be before start");
  const skip = [except ?? []].flat().map((d) => { const at = new Date(when(d).at); at.setHours(a.at.getHours(), a.at.getMinutes(), 0, 0); return at; });
  return { rule: `FREQ=${EVERY[repeat]}${last ? `;UNTIL=${day(last)}${a.timed ? "T235959" : ""}` : ""}`, skip,
    words: `, every ${repeat}${last ? ` until ${show(last, true)}` : ""}${skip.length ? `, not on ${skip.map((d) => show(d, true)).join(", ")}` : ""}` };
}
const clock = (d) => `${day(d)}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
/** The event as a calendar file (RFC 5545), which Calendar takes without a script: {ics, said}. Throws on a bad date. */
export function icsEvent({ title, start, end, alert_minutes, location, notes, repeat, until, except }, id = randomUUID()) {
  if (!String(title ?? "").trim()) throw new Error("title is required");
  const a = when(start), b = end ? when(end) : { at: new Date(+a.at + 3_600_000) };
  if (a.timed && b.at <= a.at) throw new Error("end must be after start");
  const last = new Date(+(end ? b.at : a.at)); // an all-day event ends on the day after its last one
  last.setDate(last.getDate() + 1);
  const alert = Number.isFinite(alert_minutes) && alert_minutes >= 0 ? Math.round(alert_minutes) : null;
  const again = repeats({ repeat, until, except }, a), t = again ? clock : stamp; // a repeating event keeps its hour in summer and winter
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Jarvis//EN", "BEGIN:VEVENT", `UID:${id}`, `DTSTAMP:${stamp(new Date())}`,
    ...(a.timed ? [`DTSTART:${t(a.at)}`, `DTEND:${t(b.at)}`] : [`DTSTART;VALUE=DATE:${day(a.at)}`, `DTEND;VALUE=DATE:${day(last)}`]),
    ...(again ? [`RRULE:${again.rule}`, ...again.skip.map((d) => (a.timed ? `EXDATE:${clock(d)}` : `EXDATE;VALUE=DATE:${day(d)}`))] : []),
    `SUMMARY:${ical(title)}`, ...(location ? [`LOCATION:${ical(location)}`] : []), ...(notes ? [`DESCRIPTION:${ical(notes)}`] : []),
    ...(alert === null ? [] : ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${ical(title)}`, `TRIGGER:-PT${alert}M`, "END:VALARM"]), "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
  return { ics, said: `“${title}” on ${show(a.at, !a.timed)}${again?.words ?? ""}${alert === null ? "" : `, with an alert ${alert} minutes before`}` };
}

async function add({ title, start, end, calendar, alert_minutes, location, notes, repeat, until, except }, run) {
  const alert = Number.isFinite(alert_minutes) && alert_minutes >= 0 ? -Math.round(alert_minutes) : null;
  if (!String(title ?? "").trim()) return { text: "error: title is required" };
  const a = when(start), b = end ? when(end) : { at: new Date(+a.at + 3_600_000) };
  if (a.timed && b.at <= a.at) return { text: "error: end must be after start" };
  const again = repeats({ repeat, until, except }, a);
  const name = await jxa(`const C = Application("Calendar"), want = ${JSON.stringify(calendar ?? "")};
    const c = C.calendars().find((x) => x.writable() && (!want || x.name().toLowerCase() === want.toLowerCase()));
    if (!c) throw new Error("no calendar" + (want ? " called " + want : "") + " can be written to");
    const e = C.Event({ summary: ${JSON.stringify(String(title))}, startDate: new Date(${+a.at}), endDate: new Date(${+b.at}), alldayEvent: ${!a.timed}${location ? `, location: ${JSON.stringify(String(location))}` : ""}${notes ? `, description: ${JSON.stringify(String(notes))}` : ""} });
    c.events.push(e);${again ? ` e.recurrence = ${JSON.stringify(again.rule)};${again.skip.length ? ` e.excludedDates = [${again.skip.map((d) => `new Date(${+d})`).join(", ")}];` : ""}` : ""}${alert === null ? "" : ` e.displayAlarms.push(C.DisplayAlarm({ triggerInterval: ${alert} }));`} C.viewCalendar({ at: new Date(${+a.at}) }); c.name()`, 30000, run);
  return { text: `ok: added “${title}” on ${show(a.at, !a.timed)}${again?.words ?? ""} to the calendar ${name}${alert === null ? "" : `, with an alert ${-alert} minutes before`}` };
}
