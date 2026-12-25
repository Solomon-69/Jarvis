// out.jsonl of sites.swift -> src/maps/sites.json: node tools/maps/build-sites.mjs <out.jsonl> <search.json> <bangs.json>
// search.json: {host: "https://…{{{s}}}…"}; bangs.json: kagisearch/bangs (MIT), for the names people use. Only labels and addresses of
// public pages; anything that is not a fixed part of the page (headlines, prices, numbers, sign-in) is left out.
import { readFileSync, writeFileSync } from "node:fs";
import { READY, SEARCH } from "./ready-links.mjs";

// Several out files, joined by commas: a later one replaces the results page of an earlier one.
const [, , outFiles, searchFile, bangsFile] = process.argv, search = JSON.parse(readFileSync(searchFile, "utf8")), bangs = JSON.parse(readFileSync(bangsFile, "utf8"));
const host = (u) => { try { return new URL(u.replace("{{{s}}}", "x")).hostname.replace(/^www\./, ""); } catch { return ""; } };
const DULL = /^(?:skip|jump|aller au|passer|sign|log|connexion|se connecter|s'inscrire|register|create account|join|subscribe|privacy|terms|cookie|accessibility|main content|menu|more|home|accueil|results?|next|previous|\d|main navigation|footer|show|close|open|toggle|en|fr|english|français)\b/i;
const OTHER_LANGUAGE = /^https:\/\/[a-z]{2,3}\.(?:wiki|m\.wiki)/;
const names = {};
for (const b of bangs) (names[host(b.u)] ??= new Set()).add(b.s.replace(/\s*\(.*?\)\s*/g, "").trim());

Object.assign(search, SEARCH);
const out = {};
let seen = 0, blocked = 0;
const looked = new Map();
for (const f of outFiles.split(",")) for (const line of readFileSync(f, "utf8").split("\n").filter(Boolean)) { const r = JSON.parse(line), had = looked.get(r.host); looked.set(r.host, had ? { ...had, ...r, home: r.home && !r.home.blocked ? r.home : had.home } : r); }
for (const r of looked.values()) {
  const h = r.host, home = r.home?.blocked ? null : r.home, res = r.results?.blocked ? null : r.results;
  seen++;
  if (!home && !res) { blocked++; if (!search[h] && !READY[h]) continue; }
  const m = {}, bad = res && !/^ebay\./.test(h) /* shows its error page to programs only */ && /404|doesn.t exist|not found|page introuvable|error/i.test(res.title);
  const parts = h.replace(/\.(?:co|com|org|ac|gov|net)\.[a-z]{2}$/, ".x").split("."), stem = parts.length === 2 ? parts[0] : "", same = (n) => n.toLowerCase().replace(/[^\p{L}\d]/gu, "") === stem.replace(/-/g, "");
  const given = [...(names[h] ?? [])].filter((n) => n.length > 1 && n.length < 26 && !/search|\d{3}/i.test(n));
  const all = given.filter((n, i) => same(n) || (i === 0 && given.length < 3)); // "Ikea Canada" and "BBC Food" are not names of the whole site
  m.n = [...new Set([h, ...(stem.length > 2 ? [stem] : []), ...all])].filter((n, i, a) => a.findIndex((o) => o.toLowerCase() === n.toLowerCase()) === i);
  if (search[h] && !bad) m.s = search[h];
  const box = home?.box?.name ? home.box : res?.box?.name ? res.box : null;
  if (box && !/\d{3}/.test(box.name)) { m.b = box.name; const o = home?.opener; if (home?.box && !home.box.shown && o && o.length < 30) m.o = o; }
  const count = {};
  for (const [, p] of home?.links ?? res?.links ?? []) count[p] = (count[p] ?? 0) + 1; // two names for one address: the part that told them apart is not kept
  const l = (home?.links ?? res?.links ?? []).map(([t, p]) => [t.replace(/^(.{3,}?)\s+\1$/, "$1"), p]).filter(([t, p]) => count[p] === 1 && t.length < 40 && !OTHER_LANGUAGE.test(p) && !DULL.test(t) && !/\d{4,}|\/(?:19|20)\d\d\//.test(p) && !/[%?#]/.test(p)).slice(0, 14);
  if (l.length) m.l = l;
  const s = res?.sort;
  if (s?.param && s.options.filter(([, v]) => v && !/^https?:|^\//.test(v)).length > 1) m.sort = { p: s.param, o: s.options.filter(([t, v]) => v && t && v.length < 40).slice(0, 8) };
  if (res?.filters?.length) m.f = [...new Set(res.filters)];
  const no = home?.no ?? res?.no;
  if (no) m.no = no;
  if (READY[h]) m.t = READY[h];
  if (m.s || m.b || m.l || m.t) out[h] = m;
}
writeFileSync(new URL("../../src/maps/sites.json", import.meta.url), `{\n${Object.entries(out).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}\n`);
const v = Object.values(out);
console.log(`${seen} looked at, ${blocked} closed to us, ${v.length} sites: ${v.filter((m) => m.s).length} search links, ${v.filter((m) => m.b).length} search boxes, ${v.filter((m) => m.l).length} menus, ${v.filter((m) => m.no).length} cookie answers, ${v.filter((m) => m.sort).length} sorts`);
