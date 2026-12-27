// The days on which a repeating event falls. Calendar answers with its first day only: "Painter, every day until Thursday" was listed on the
// Wednesday alone, taken for lost, and entered again (27 Dec 2026).
export const DAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"], MOST = 4000;

/** "FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270401T235959" -> its parts. */
export function rule(text) {
  const r = Object.fromEntries(String(text ?? "").replace(/^RRULE:/i, "").split(";").map((p) => p.split("=")).filter((p) => p.length === 2).map(([k, v]) => [k.toUpperCase(), v]));
  const u = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?/.exec(r.UNTIL ?? "");
  const until = !u ? Infinity : u[4] === undefined ? +new Date(+u[1], u[2] - 1, +u[3], 23, 59, 59) : u[7] ? Date.UTC(+u[1], u[2] - 1, +u[3], +u[4], +u[5], +u[6]) : +new Date(+u[1], u[2] - 1, +u[3], +u[4], +u[5], +u[6]);
  return { every: r.FREQ ?? "", step: Math.max(1, Number(r.INTERVAL) || 1), count: Number(r.COUNT) || Infinity, until, days: (r.BYDAY ?? "").split(",").filter((d) => DAY.includes(d)),
    nth: (r.BYDAY ?? "").split(",").map((d) => /^([+-]?\d+)(SU|MO|TU|WE|TH|FR|SA)$/.exec(d)).filter(Boolean).map((x) => [Number(x[1]), x[2]]), dates: (r.BYMONTHDAY ?? "").split(",").filter(Boolean).map(Number), place: (r.BYSETPOS ?? "").split(",").filter(Boolean).map(Number) };
}

/** The starts, between `from` and `to` (milliseconds), of an event that begins at `start`, lasts `long` and repeats by `text`; `skip`: starts left out. */
export function occurrences({ start, long, text, skip = [] }, from, to) {
  const r = rule(text), first = new Date(start), left = new Set(skip.map((s) => new Date(s).toDateString())), out = [];
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(r.every)) return start < to && start + long > from ? [start] : [];
  const at = (y, m, d) => new Date(y, m, d, first.getHours(), first.getMinutes(), first.getSeconds());
  const y = first.getFullYear(), m = first.getMonth(), d = first.getDate();
  let n = 0;
  for (let i = 0; i < MOST && n < r.count; i++) {
    const k = i * r.step;
    let group;
    if (r.every === "DAILY") group = [at(y, m, d + k)].filter((x) => !r.days.length || r.days.includes(DAY[x.getDay()]));
    else if (r.every === "WEEKLY") {
      const monday = d - ((first.getDay() + 6) % 7);
      group = (r.days.length ? r.days : [DAY[first.getDay()]]).map((x) => at(y, m, monday + 7 * k + ((DAY.indexOf(x) + 6) % 7))).sort((a, b) => a - b).filter((x) => +x >= start);
    } else if (r.every === "MONTHLY" && (r.nth.length || r.dates.length || (r.days.length && r.place.length))) {
      // "the second Tuesday", "the last Friday", "the 1st and the 15th", "the first weekday"
      const whole = Array.from({ length: new Date(y, m + k + 1, 0).getDate() }, (_, x) => at(y, m + k, x + 1)), pick = (l, p) => (p > 0 ? l[p - 1] : l[l.length + p]);
      group = r.nth.length ? r.nth.map(([p, w]) => pick(whole.filter((x) => DAY[x.getDay()] === w), p)) : r.dates.length ? r.dates.map((p) => pick(whole, p)) : r.place.map((p) => pick(whole.filter((x) => r.days.includes(DAY[x.getDay()])), p));
      group = group.filter((x) => x && +x >= start).sort((a, b) => a - b);
    } else group = [r.every === "MONTHLY" ? at(y, m + k, d) : at(y + k, m, d)].filter((x) => x.getDate() === d); // the 31st: only months that have one
    for (const x of group) {
      if (+x > r.until || +x >= to) return out;
      n += 1;
      if (n > r.count) return out;
      if (+x + long > from && !left.has(x.toDateString())) out.push(+x);
    }
  }
  return out;
}

// Calendar needs 8 ms for each event of each question (40 ms while it is hidden), whatever is asked. So the days and rules of all events are read in
// three questions, and the rest only of those that are wanted: the reckoning above goes along into the script.
const RECKON = `const DAY = ${JSON.stringify(DAY)}, MOST = ${MOST}; ${rule} ${occurrences}`;

/** Every event between `from` and `to` (milliseconds), a repeating one on each of its days: [{ title, start, end, day, calendar, repeats }]. */
export async function eventsBetween(from, to, ask) {
  const got = JSON.parse(await ask(`${RECKON}
    const all = Application("Calendar").calendars, names = all.name(), starts = all.events.startDate(), ends = all.events.endDate(), rules = all.events.recurrence(), out = [];
    starts.forEach((l, k) => l.forEach((s, i) => {
      if (!s || !ends[k][i]) return;
      const start = +s, long = +ends[k][i] - start, text = rules[k][i] || "", find = (skip) => occurrences({ start, long, text, skip }, ${from}, ${to});
      if (!find([]).length) return;
      const e = all[k].events[i], days = find(text ? (e.excludedDates() || []).map(Number) : []);
      if (!days.length) return;
      const more = { title: e.summary(), day: e.alldayEvent(), calendar: names[k], repeats: !!text };
      days.forEach((at) => out.push({ ...more, start: at, end: at + long }));
    }));
    JSON.stringify(out)`));
  return got.sort((x, y) => x.start - y.start);
}
