// Compares dates exactly, which language models get wrong: which of some events overlap, what day each is and how long it lasts.
export const DATES_HELP = "Check events for clashes: pass every event with its start and end; answers which overlap, with weekdays. Always use it before saying whether dates clash.";
export const DATES_PROPERTIES = {
  events: {
    type: "array", description: "Every event",
    items: { type: "object", properties: { name: { type: "string" }, start: { type: "string", description: "YYYY-MM-DD, or YYYY-MM-DD HH:MM" }, end: { type: "string", description: "Same form; leave out for a single day or a point in time" } }, required: ["name", "start"] },
  },
};

const RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/;
const DAY = 86_400_000, HOUR = 3_600_000;

/** {start, end} in ms; an end without a time lasts to the end of that day, a start alone the day, or an hour when it has a time. */
export function span({ start, end }) {
  const read = (s) => { const m = RE.exec(String(s ?? "").trim()); return m && { at: new Date(+m[1], m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)).getTime(), timed: m[4] !== undefined }; };
  const a = read(start), b = read(end || start);
  if (!a || !b) return null;
  const until = end ? (b.timed ? b.at : b.at + DAY) : a.at + (a.timed ? HOUR : DAY);
  return until > a.at ? { start: a.at, end: until, timed: a.timed } : null;
}

export function clashes(events) {
  const known = events.map((e) => ({ ...e, span: span(e) }));
  const pairs = [];
  known.forEach((a, i) => known.slice(i + 1).forEach((b) => { if (a.span && b.span && a.span.start < b.span.end && b.span.start < a.span.end) pairs.push([a, b]); }));
  return { known, pairs };
}

const day = (ms) => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export function runDates(args = {}) {
  if (!Array.isArray(args.events) || !args.events.length) return { text: "error: events is required" };
  const { known, pairs } = clashes(args.events);
  const bad = known.filter((e) => !e.span);
  if (bad.length) return { text: `error: dates must be YYYY-MM-DD, end after start: ${bad.map((e) => e.name).join(", ")}` };
  const list = known.map((e) => `- ${e.name}: ${day(e.span.start)}${e.span.end - e.span.start > DAY ? ` to ${day(e.span.end - 1)}` : ""}`).join("\n");
  const over = pairs.map(([a, b]) => `CLASH: ${a.name} and ${b.name} overlap on ${day(Math.max(a.span.start, b.span.start))}${Math.min(a.span.end, b.span.end) - Math.max(a.span.start, b.span.start) > DAY ? ` to ${day(Math.min(a.span.end, b.span.end) - 1)}` : ""}`);
  return { text: `ok: ${pairs.length ? over.join("\n") : "no clashes"}\n${list}` };
}
