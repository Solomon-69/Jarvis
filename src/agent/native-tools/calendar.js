// macOS Calendar tool: list the events between two days or add one, through Apple Events, without opening Calendar on screen.
import { randomUUID } from "node:crypto";
import { exec, jxa } from "./sh.js";

export const CALENDAR_HELP = "Apple Calendar: list the events from one day to another, or add an event, in one call.";
export const CALENDAR_PROPERTIES = {
  action: { type: "string", enum: ["list", "add"] },
  from: { type: "string", description: "list: first day, YYYY-MM-DD" },
  to: { type: "string", description: "list: last day, YYYY-MM-DD; the first day when left out" },
  title: { type: "string", description: "add: the event's title" },
  start: { type: "string", description: "add: YYYY-MM-DD HH:MM, or YYYY-MM-DD for the whole day" },
  end: { type: "string", description: "add: same form; one hour later when left out" },
  alert_minutes: { type: "number", description: "add: an alert so many minutes before (60 for an hour)" },
  location: { type: "string", description: "add: where" },
  notes: { type: "string", description: "add: notes" },
  calendar: { type: "string", description: "add: calendar name, only when the user names one" },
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
  } catch (e) { return { text: `error: ${e.message}` }; }
  return { text: "error: action must be list or add" };
}

async function list({ from, to }, run) {
  const a = when(from).at, b = when(to || from).at;
  const until = +new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1);
  const out = JSON.parse(await jxa(`const a = new Date(${+a}), b = new Date(${until}), out = [];
    for (const c of Application("Calendar").calendars()) {
      const f = c.events.whose({ _and: [{ startDate: { _lessThan: b } }, { endDate: { _greaterThan: a } }] });
      const t = f.summary(), s = f.startDate(), e = f.endDate(), d = f.alldayEvent();
      t.forEach((x, i) => out.push({ title: x, start: +s[i], end: +e[i], day: d[i], calendar: c.name() }));
    }
    JSON.stringify(out)`, 40000, run)).sort((x, y) => x.start - y.start);
  if (!out.length) return { text: `ok: nothing in Calendar from ${show(a, true)} to ${show(b, true)}` };
  return { text: `ok: ${out.length} events\n${out.map((e) => `- ${show(new Date(e.start), e.day)}${e.day ? "" : ` to ${pad(new Date(e.end).getHours())}:${pad(new Date(e.end).getMinutes())}`}: ${e.title} (${e.calendar})`).join("\n")}` };
}

const stamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
const day = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const ical = (s) => String(s).replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
/** The event as a calendar file (RFC 5545), which Calendar takes without a script: {ics, said}. Throws on a bad date. */
export function icsEvent({ title, start, end, alert_minutes, location, notes }, id = randomUUID()) {
  if (!String(title ?? "").trim()) throw new Error("title is required");
  const a = when(start), b = end ? when(end) : { at: new Date(+a.at + 3_600_000) };
  if (a.timed && b.at <= a.at) throw new Error("end must be after start");
  const last = new Date(+(end ? b.at : a.at)); // an all-day event ends on the day after its last one
  last.setDate(last.getDate() + 1);
  const alert = Number.isFinite(alert_minutes) && alert_minutes >= 0 ? Math.round(alert_minutes) : null;
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Jarvis//EN", "BEGIN:VEVENT", `UID:${id}`, `DTSTAMP:${stamp(new Date())}`,
    ...(a.timed ? [`DTSTART:${stamp(a.at)}`, `DTEND:${stamp(b.at)}`] : [`DTSTART;VALUE=DATE:${day(a.at)}`, `DTEND;VALUE=DATE:${day(last)}`]),
    `SUMMARY:${ical(title)}`, ...(location ? [`LOCATION:${ical(location)}`] : []), ...(notes ? [`DESCRIPTION:${ical(notes)}`] : []),
    ...(alert === null ? [] : ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${ical(title)}`, `TRIGGER:-PT${alert}M`, "END:VALARM"]), "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
  return { ics, said: `“${title}” on ${show(a.at, !a.timed)}${alert === null ? "" : `, with an alert ${alert} minutes before`}` };
}

async function add({ title, start, end, calendar, alert_minutes, location, notes }, run) {
  const alert = Number.isFinite(alert_minutes) && alert_minutes >= 0 ? -Math.round(alert_minutes) : null;
  if (!String(title ?? "").trim()) return { text: "error: title is required" };
  const a = when(start), b = end ? when(end) : { at: new Date(+a.at + 3_600_000) };
  if (a.timed && b.at <= a.at) return { text: "error: end must be after start" };
  const name = await jxa(`const C = Application("Calendar"), want = ${JSON.stringify(calendar ?? "")};
    const c = C.calendars().find((x) => x.writable() && (!want || x.name().toLowerCase() === want.toLowerCase()));
    if (!c) throw new Error("no calendar" + (want ? " called " + want : "") + " can be written to");
    const e = C.Event({ summary: ${JSON.stringify(String(title))}, startDate: new Date(${+a.at}), endDate: new Date(${+b.at}), alldayEvent: ${!a.timed}${location ? `, location: ${JSON.stringify(String(location))}` : ""}${notes ? `, description: ${JSON.stringify(String(notes))}` : ""} });
    c.events.push(e);${alert === null ? "" : ` e.displayAlarms.push(C.DisplayAlarm({ triggerInterval: ${alert} }));`} c.name()`, 30000, run);
  return { text: `ok: added “${title}” on ${show(a.at, !a.timed)} to the calendar ${name}${alert === null ? "" : `, with an alert ${-alert} minutes before`}` };
}
