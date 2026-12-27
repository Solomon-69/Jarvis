// Changing and deleting calendar entries. "Cancel Monday's gym" means that Monday, not every gym of the year: one day is taken out of a repeating
// entry, or moved, and the other days stay. All of them only when that was asked for (all: true). First the entries with that title are read,
// then it is decided here which are meant, then they are changed by their own id.
import { DAY, occurrences, rule } from "./calendar-days.js";
import { day, EVERY, repeats, show, when } from "./calendar.js";
import { exec, jxa } from "./sh.js";

const YEAR = 366 * 86_400_000, NAMED = 8;
const midnight = (d, plus = 0) => +new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus);
const each = (hit, from, to) => occurrences({ start: hit.start, long: Math.max(hit.long, 1), text: hit.rule, skip: hit.skip }, from, to).filter((at) => at >= from);

/** Which are meant: { picks: [{ hit, days: [starts], whole }] } or { error }. `hits`: [{ start, long, rule, skip, … }]. */
export function choose(hits, { title, from, to, all, series = false }, now = new Date()) {
  const a = from ? when(from).at : now, lo = midnight(a), hi = to ? midnight(when(to).at, 1) : lo + YEAR;
  const found = hits.map((hit) => ({ hit, days: each(hit, lo, hi) })).filter((f) => f.days.length);
  if (!found.length) return { error: `no event called “${title}” from ${show(a, true)} on` };
  const whole = (f) => ({ ...f, whole: true });
  if (all) return { picks: found.map(whole) };
  const onDay = from && !to ? found.map((f) => ({ ...f, days: f.days.filter((d) => d < midnight(a, 1)) })).filter((f) => f.days.length) : [];
  const picks = to ? found : onDay.length ? onDay : found.length === 1 && !found[0].hit.rule ? found : [];
  if (picks.length) return { picks: picks.map((f) => (!f.hit.rule || series ? whole(f) : { ...f, whole: false })) };
  if (series && found.length === 1) return { picks: found.map(whole) };
  const days = found.flatMap((f) => f.days.map((d) => ({ d, f }))).sort((x, y) => x.d - y.d);
  return { error: `“${title}” is there ${days.length > NAMED ? `more than ${NAMED}` : days.length} times: ${days.slice(0, NAMED).map(({ d, f }) => `${show(new Date(d), f.hit.day)}${f.hit.rule ? " (repeats)" : ""}`).join(", ")}. Say which: from (its day), from and to, or all: true for every one` };
}

const js = (ms) => `new Date(${+ms})`;
/** The start of an entry moved as the day `at` moves to `to`: whole days, and the new hour. */
function shift(start, at, to) {
  const days = Math.round((midnight(new Date(to)) - midnight(new Date(at))) / 86_400_000), s = new Date(start), t = new Date(to);
  return { days, start: +new Date(s.getFullYear(), s.getMonth(), s.getDate() + days, t.getHours(), t.getMinutes()) };
}

/** A repeating rule moved by whole days: its weekdays and its last day go along. */
function moved(text, days) {
  if (!days) return text;
  const r = rule(text);
  if (r.every !== "WEEKLY" && /BYDAY|BYMONTHDAY|BYSETPOS/i.test(text)) throw new Error("this one repeats on a fixed day of the month: delete it and add it again on the new day");
  const u = Number.isFinite(r.until) ? new Date(r.until) : null;
  if (u) u.setDate(u.getDate() + days);
  return text.replace(/BYDAY=([^;]+)/i, (_, l) => `BYDAY=${l.split(",").map((d) => DAY[(((DAY.indexOf(d) + days) % 7) + 7) % 7]).join(",")}`).replace(/UNTIL=[^;]+/i, u ? `UNTIL=${day(u)}T235959` : "");
}

/** The lines of script that change one entry `e`. */
function changes({ hit, days, whole }, { to, long, again, until, except }) {
  if (!whole) { // one day of a series: written as an entry of its own first, then taken out of the series
    if (days.length > 1) throw new Error("one day at a time: from is its day");
    return `const p = { summary: e.summary(), startDate: ${js(to)}, endDate: ${js(+to + (long || hit.long))}, alldayEvent: false }, l = e.location(), n = e.description(); if (l) p.location = l; if (n) p.description = n;
      c.events.push(C.Event(p)); ${skips(hit, days)}`;
  }
  const s = to ? shift(hit.start, days[0], to) : { days: 0, start: hit.start }, end = s.start + (long || hit.long), out = [];
  if (to) out.push(s.start > hit.start ? `e.endDate = ${js(end)}; e.startDate = ${js(s.start)};` : `e.startDate = ${js(s.start)}; e.endDate = ${js(end)};`);
  if (again) out.push(`e.recurrence = ${JSON.stringify(again.rule)};${again.skip.length ? ` e.excludedDates.set([${again.skip.map((d) => { const t = new Date(s.start), x = new Date(d); x.setHours(t.getHours(), t.getMinutes(), 0, 0); return js(x); }).join(", ")}]);` : ""}`);
  else if (hit.rule) {
    let text = moved(hit.rule, s.days);
    if (until) text = `${text.replace(/;?(?:UNTIL|COUNT)=[^;]*/gi, "")};UNTIL=${day(when(until).at)}T235959`;
    if (text !== hit.rule) out.push(`e.recurrence = ${JSON.stringify(text)};`);
    const left = except.map((d) => +when(d).at), gone = [...hit.skip.map((d) => shift(d, days[0], to ?? days[0]).start), ...left.map((d) => { const t = new Date(s.start), x = new Date(d); x.setHours(t.getHours(), t.getMinutes(), 0, 0); return +x; })];
    if (gone.length && (left.length || to)) out.push(`e.excludedDates.set([${gone.map(js).join(", ")}]);`);
  }
  return out.join(" ");
}
// (written as a property, a list of dates arrives as one date of 1904)
const skips = (hit, days) => `e.excludedDates.set([${[...hit.skip, ...days].map(js).join(", ")}]);`;
const gone = "const r = e.recurrence(); try { if (r) e.recurrence = \"FREQ=DAILY;COUNT=1\"; C.delete(e); } catch (x) { if (r) e.recurrence = r; throw x; }"; // of a repeating entry only the first day went

/** {action: change | delete, title, from?, to?, all?, start?, end?, repeat?, until?, except?, calendar?}. */
export async function alter({ action, title, from, to, all, start, end, repeat, until, except, calendar }, run = exec) {
  if (!String(title ?? "").trim()) return { text: "error: title is required" };
  const change = action === "change", at = change && start ? when(start) : null, days = [except ?? []].flat();
  if (change && !at && !EVERY[repeat] && !until && !days.length) return { text: "error: change needs start, repeat, until or except" };
  if (at && !at.timed) return { text: "error: start needs a time" };
  const long = at && end ? +when(end).at - +at.at : 0;
  if (long < 0) return { text: "error: end must be after start" };
  const hits = JSON.parse(await jxa(`const out = []; Application("Calendar").calendars().forEach((c) => { if (!c.writable()${calendar ? ` || c.name().toLowerCase() !== ${JSON.stringify(String(calendar).toLowerCase())}` : ""}) return;
    for (const e of c.events.whose({ summary: ${JSON.stringify(String(title))} })()) out.push({ in: c.name(), id: e.uid(), start: +e.startDate(), long: e.endDate() - e.startDate(), rule: e.recurrence() || "", skip: (e.excludedDates() || []).map(Number), day: e.alldayEvent() }); }); JSON.stringify(out)`, 40000, run));
  let { picks, error } = choose(hits, { title, from, to, all, series: change && Boolean(repeat || until || days.length) });
  if (error) return { text: `error: ${error}` };
  if (change && all && picks.filter((p) => p.hit.rule).length === 1) picks = picks.filter((p) => p.hit.rule); // "all" is the series; what was moved out of it has its own day
  if (change && picks.length > 1) return { text: `error: ${picks.length} events are called “${title}” there: change them one at a time (from: the day of the one, or calendar)` };
  if (change && !repeat && (until || days.length) && !picks[0].hit.rule) return { text: `error: “${title}” does not repeat: give repeat as well` };
  const again = change ? repeats({ repeat, until, except }, at ?? { at: new Date(picks[0].days[0]), timed: !picks[0].hit.day }) : null;
  const lines = picks.map((p) => ({ in: p.hit.in, id: p.hit.id, run: change ? changes(p, { to: at?.at, long, again, until, except: days }) : p.whole || !each({ ...p.hit, skip: [...p.hit.skip, ...p.days] }, 0, p.hit.start + 5 * YEAR).length ? gone : skips(p.hit, p.days) }));
  await jxa(`const C = Application("Calendar"); ${lines.map((l) => `{ const c = C.calendars.byName(${JSON.stringify(l.in)}), e = c.events.byId(${JSON.stringify(l.id)}); ${l.run} }`).join("\n")} "ok"`, 40000, run);
  const shown = picks.flatMap((p) => (p.whole ? [`${show(new Date(p.days[0]), p.hit.day)}${p.hit.rule ? ", with all its repeats" : ""}`] : p.days.map((d) => show(new Date(d), p.hit.day)))), part = picks.some((p) => !p.whole);
  const rest = part ? "; its other days stay as they were (all: true means every one)" : "";
  if (!change) return { text: `ok: deleted “${title}” on ${shown.slice(0, NAMED).join(", ")}${shown.length > NAMED ? ` and ${shown.length - NAMED} more` : ""}${rest}` };
  const more = again?.words ?? `${until ? `, until ${show(when(until).at, true)}` : ""}${days.length ? `, not on ${days.map((d) => show(when(d).at, true)).join(", ")}` : ""}`;
  return { text: `ok: “${title}” ${at ? `is on ${show(at.at)}${more} now` : `is changed${more}`}${rest}` };
}
