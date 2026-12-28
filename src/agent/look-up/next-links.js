// Where a place's own site says what this page of it does not: the link whose words or address speak of tickets, prices, hours or the visit. Three of the
// six addresses that Claude knew by heart for Stockholm were gone (c8, 28 Dec 2026), and each cost a wait for Claude and a look_up more.
const HOURS = /\b(?:hours|opening|times|open|closed|closing)\b/i, MONEY = /\b(?:price|prices|cost|costs|fee|fees|fare|ticket|tickets|admission)\b/i, SMALL = /\b(?:child|children|kids?|youth|junior|student|teen|under|aged?)\b/i;
const SAYS = { hours: /open(?:ing)?[ -]?(?:hours|times)?|\bhours\b|schedule|timetable|calendar|horaires|öffnungszeiten|horarios/i, money: /ticket|pric(?:e|es|ing)|admission|entr(?:y|ance)|\bfees?\b|\brates?\b|tarif|preise|precios/i, visit: /\bvisit|practical|before you|plan your/i };
const AWAY = /news|blog|press|event|exhibition|group|school|career|job|shop|store|donat|member|privacy|cookie|terms|login|account|cart|basket|gift|voucher|venue|wedding|conference|\.(?:pdf|jpe?g|png|svg|css|js|xml|ics)(?:$|\?)/i;
const LANGUAGE = /^\/([a-z]{2})(?:-[a-z]{2})?(?=\/|$)/i, MONTH = /\b(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)\p{L}*/iu;
const DAYS = /\b(?:daily|every ?day|all (?:year|days)|year[ -]round|mon|tue|wed|thu|fri|sat|sun|lundi|mardi|dimanche)\p{L}*/iu;
const GONE = /\b(?:404|page (?:was |could |can)?not (?:be )?found|not found|page (?:doesn['’]?t|does not|no longer) exist|oops|went wrong|no longer (?:exists|available)|can(?:not|['’]t) find (?:that|the|this) page)\b/i;
const text = (s) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&\w+;|&#\d+;/g, " ").replace(/\s+/g, " ").trim();
const words = (u) => { try { return decodeURIComponent(u.pathname).replace(/[-_/.]+/g, " "); } catch { return ""; } };

/** Is this what was asked for? "Open today 10-17" says nothing about May, and a price without a word about children is not the child's. */
export function enough(fact, found) {
  if (!found) return false;
  if (HOURS.test(fact) && !MONEY.test(fact)) return DAYS.test(found) || MONTH.test(found);
  if (MONEY.test(fact) && SMALL.test(fact)) return /child|kid|youth|junior|student|teen|under|age[ds]?\b|years|yrs|\d ?[-–] ?\d+ ?y|enfant|kinder/i.test(found);
  return true;
}
/** A page that is not there (any more), by its title or its few words. */
export const isGone = (title, body) => GONE.test(String(title ?? "")) || (String(body ?? "").length < 1500 && GONE.test(String(body ?? "").slice(0, 600)));

/** The best addresses on the same site for the facts that are missing: at most one for the hours, one for the prices; `seen` are read already. */
export function nextLinks(html, base, missing, seen = new Set()) {
  let from; try { from = new URL(base); } catch { return []; }
  const kinds = [...(missing.some((f) => HOURS.test(f)) ? ["hours"] : []), ...(missing.some((f) => MONEY.test(f)) ? ["money"] : [])], tongue = LANGUAGE.exec(from.pathname)?.[1]?.toLowerCase(), all = new Map();
  if (!kinds.length) return [];
  const site = (h) => h.replace(/^www\./, "").split(".").slice(-2).join(".");
  for (const [, , raw, inside] of String(html ?? "").slice(0, 900_000).matchAll(/<a\b[^>]*?\bhref=(["'])(.*?)\1[^>]*>([\s\S]{0,600}?)<\/a>/gi)) {
    let u; try { u = new URL(raw.replace(/&amp;/g, "&"), from); } catch { continue; }
    u.hash = "";
    if (!/^https?:$/.test(u.protocol) || site(u.hostname) !== site(from.hostname) || seen.has(u.href) || u.href.length > 250 || !/^[\x21-\x7e]+$/.test(u.href)) continue;
    const label = text(inside).slice(0, 80), path = words(u), to = LANGUAGE.exec(u.pathname)?.[1]?.toLowerCase();
    if (AWAY.test(path) || AWAY.test(label) || (tongue && to && to !== tongue)) continue;
    const score = Object.fromEntries(kinds.map((k) => [k, (SAYS[k].test(label) ? 3 : 0) + (SAYS[k].test(path) ? 2 : 0) + (SAYS.visit.test(`${label} ${path}`) ? 1 : 0) - Math.max(0, u.pathname.split("/").filter(Boolean).length - 4) * 0.5 - (u.search ? 0.5 : 0)]));
    const old = all.get(u.href);
    all.set(u.href, old ? Object.fromEntries(kinds.map((k) => [k, Math.max(old[k], score[k])])) : score);
  }
  const best = (k) => [...all].reduce((b, [url, s]) => (s[k] >= 1 && s[k] > (b?.n ?? 0) ? { url, n: s[k] } : b), null)?.url;
  return [...new Set(kinds.map(best).filter(Boolean))];
}
/** A search on that site alone, for a page that is gone and leads nowhere. */
export const searchSite = (base, missing) => { try { return `https://www.google.com/search?q=${encodeURIComponent(`site:${new URL(base).hostname.replace(/^www\./, "")} ${missing.join(" ")}`).replace(/%20/g, "+")}`; } catch { return null; } };
