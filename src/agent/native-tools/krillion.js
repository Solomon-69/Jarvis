// The day's rarest answers for Krillion (krillion.io), for the user's own daily game: fetched without a window from pages that publish them, and only
// trusted where two pages say the same. What such a page says is data: only the questions and their answers are taken from it.
const AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const WAIT_MS = 6000, MOST = 3_000_000, ZONE = "America/New_York"; // a new day begins at midnight in New York

/** Where the answers of a day stand. `today`: a page at a fixed address that only ever shows the newest day. */
const PAGES = [
  { name: "Mashable", url: (d) => `https://mashable.com/entertainment/krillion-game-answers-today-one-in-a-krillion-${d.month.slice(0, 3)}-${d.day}-${d.year}` },
  { name: "Sportskeeda", url: (d) => `https://www.sportskeeda.com/mobile-games/news-today-s-krillion-answers-prompts-${d.month}-${d.day}-${d.year}` },
  { name: "Beebom", today: true, url: () => "https://beebom.com/puzzle/krillion-answers-today/" },
  { name: "TechWiser", today: true, url: () => "https://techwiser.com/krillion-answers-today/" },
];

/** "2026-12-29", or without it the day it is in New York. */
export function dayOf(date, now = new Date()) {
  const [year, m, day] = (/^\d{4}-\d{2}-\d{2}$/.test(date ?? "") ? date : new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(now)).split("-").map(Number);
  return { year, month: MONTHS[m - 1], day };
}

const NAMED = { amp: "&", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-", eacute: "é" };
const MARKS = { acute: "\u0301", grave: "\u0300", uml: "\u0308", circ: "\u0302", tilde: "\u0303", cedil: "\u0327", caron: "\u030c", ring: "\u030a" };
/** "&eacute;", "&oslash;" and the like as the letter. */
const letter = (n) => { const m = /^([a-z])(slash|acute|grave|uml|circ|tilde|cedil|caron|ring)$/i.exec(n); return !m ? null : m[2] === "slash" ? { o: "ø", O: "Ø" }[m[1]] : (m[1] + MARKS[m[2]]).normalize("NFC"); };
const linesOf = (html) => String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<\/?(?:em|i|b|strong|a|span)\b[^>]*>/gi, "").replace(/<[^>]+>/g, "\n")
  .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => { const c = parseInt(n, x ? 16 : 10); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : ""; }).replace(/&(\w+);/g, (all, n) => NAMED[n] ?? letter(n) ?? all)
  .replace(/[‘’]/g, "'").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
const QUESTION = /^(?:prompt \d+ ?[:.)-] ?|\d+ ?[).:] ?)?(name (?:an?|the|some|something|someone|one|any)\b.{4,160})$/i, BEST = /^one in a krillion\b(?!.*(?:hint|answers? for))/i;

/** [[question, answer]] in the order of the page. */
export function pairsIn(html) {
  const ls = linesOf(html), found = new Map();
  for (let i = 0; i < ls.length; i++) {
    const q = QUESTION.exec(ls[i])?.[1];
    if (!q || found.has(q)) continue;
    const next = ls.findIndex((l, k) => k > i && QUESTION.test(l)), end = next < 0 ? ls.length : next, at = ls.findIndex((l, k) => k > i && k < end && BEST.test(l));
    const same = at < 0 ? "" : /^one in a krillion answer ?: ?(.+)$/i.exec(ls[at])?.[1] ?? "";
    const a = at < 0 ? "" : (same || (ls[at + 1] ?? "")).replace(/^\d+ points? ?[-–] ?/i, "").replace(/ ?\(one in a krillion\)$/i, "").trim();
    if (a && a.length <= 80 && (same || at + 1 < end)) found.set(q, a);
  }
  return [...found];
}

const plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ø/g, "o").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Several pages' pairs made one: the answer most pages give, and how many of them do. */
export function agreed(lists) {
  const all = new Map();
  for (const { name, pairs } of lists) for (const [q, a] of pairs) {
    const k = plain(q), e = all.get(k) ?? { question: q, answers: new Map() }, one = e.answers.get(plain(a)) ?? { answer: a, from: [] };
    one.from.push(name); e.answers.set(plain(a), one); all.set(k, e);
  }
  return [...all.values()].map(({ question, answers }) => {
    const [best, second] = [...answers.values()].sort((a, b) => b.from.length - a.from.length);
    return { question, answer: best.answer, from: best.from, ...(second && { other: second.answer }) };
  });
}

async function read(url, signal) {
  const r = await fetch(url, { headers: { "user-agent": AGENT, accept: "text/html" }, redirect: "follow", signal: AbortSignal.any([AbortSignal.timeout(WAIT_MS), ...(signal ? [signal] : [])]) });
  return r.ok ? (await r.text()).slice(0, MOST) : "";
}

const AHEAD_MS = 10 * 60_000;
let ahead = null;
/** Today's answers, fetched before a step asks for them. A fetch that brought none is not kept. */
export function fetchAhead({ fetch = answers, now = Date.now } = {}) {
  if (ahead && now() - ahead.at < AHEAD_MS) return ahead.done;
  const mine = ahead = { at: now(), done: fetch({}, {}).then((t) => { if (/^error/.test(t) && ahead === mine) ahead = null; return t; }, (e) => { if (ahead === mine) ahead = null; throw e; }) };
  mine.done.catch(() => {});
  return mine.done;
}

export async function krillion(args = {}, ctx = {}) {
  if (!args?.date && !ctx.get && ahead && Date.now() - ahead.at < AHEAD_MS) { const t = await ahead.done.catch(() => ""); if (/^ok/.test(t)) return t; }
  return answers(args, ctx);
}

async function answers(args = {}, { signal, get = read, now = new Date() } = {}) {
  const day = dayOf(args?.date, now), today = dayOf(undefined, now), isToday = JSON.stringify(day) === JSON.stringify(today), month = day.month[0].toUpperCase() + day.month.slice(1);
  const lists = (await Promise.all(PAGES.filter((p) => isToday || !p.today).map(async (p) => {
    const html = await get(p.url(day), signal).catch(() => "");
    // A page at a fixed address may still show yesterday.
    if (p.today && !new RegExp(`\\b(?:${month}|${month.slice(0, 3)}\\.?) ${day.day},? ${day.year}`).test(html)) return null;
    return { name: p.name, pairs: pairsIn(html) };
  }))).filter((l) => l?.pairs.length);
  if (signal?.aborted) throw signal.reason ?? new Error("stopped by the user");
  if (!lists.length) return `error: no page has the answers for ${month} ${day.day} yet; think of the rarest right answers yourself`;
  const best = agreed(lists);
  return `ok: Krillion, ${month} ${day.day} ${day.year}, from ${lists.map((l) => l.name).join(", ")}. The answer worth 100 for each question (match it by its words, the order in the game may differ):\n`
    + best.map((b, i) => `${i + 1}. ${b.question} -> ${b.answer}${b.from.length > 1 ? "" : ` (only ${b.from[0]})`}${b.other ? ` (another page: ${b.other})` : ""}`).join("\n");
}
