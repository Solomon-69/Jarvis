// Several lists with different columns become one: the lines that mean the same person or thing are put together, and everything that does not fit is named,
// never settled in silence. Claude only says which column is which; no line is typed out.
const tidy = (s) => String(s ?? "").replace(/[\u200b\ufeff]/g, "").replace(/\s+/g, " ").trim(), low = (s) => tidy(s).toLowerCase();
/** A key as it is compared: capitals, spaces and accents do not count, and "Weber, Anna" is "Anna Weber". */
export const keyOf = (s) => { const t = low(s).normalize("NFD").replace(/\p{M}/gu, "").replace(/ß/g, "ss"), turned = /^([\p{L}' -]+),\s*([\p{L}' -]+)$/u.exec(t); return turned ? `${turned[2]} ${turned[1]}` : t; };

const shown = (v) => (typeof v === "number" ? Number(v.toPrecision(12)) : v);
const PHONE = /^[+(\d][\d ()/.-]{6,}$/, digits = (s) => s.replace(/\D/g, "");
/** Whether two entries say the same: a telephone number may be written with +49, 0, signs and spaces. */
function agree(a, b) {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-9;
  const x = tidy(a), y = tidy(b), any = (t) => keyOf(t).split(" ").sort().join(" "); if (any(x) === any(y)) return true;
  return PHONE.test(x) && PHONE.test(y) && /^[+0(]/.test(x) && /^[+0(]/.test(y) && digits(x).length > 6 && digits(x).slice(-8) === digits(y).slice(-8);
}
/** Whether two keys may be the same with a slip in one of them: one or two letters, or the same words in another order. Numbers in them must be equal. */
export function perhapsSame(a, b) {
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 2 || a.replace(/\D/g, "") !== b.replace(/\D/g, "")) return false;
  if (a.split(" ").sort().join(" ") === b.split(" ").sort().join(" ")) return true;
  const most = Math.min(a.length, b.length) < 9 ? 1 : 2; let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let k = 1; k <= b.length; k++) next.push(Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1))); if (Math.min(...next) > most) return false; row = next; }
  return row[b.length] <= most;
}

const some = (list, n = 12) => `${list.slice(0, n).join("; ")}${list.length > n ? `; and ${list.length - n} more` : ""}`;
const CLOSE = 600; // so many lines without a partner are compared letter by letter

/** `files`: [{ name, headings, lines, columns: { Name: "Full name" } }], `right`: the number of the one that counts when two disagree (1). `typed(column, words)` gives { v } or { bad }. */
export function mergeLists(files, { key, typed, right = 1 }) {
  if (files.length < 2) throw new Error("files needs at least two lists");
  const names = [], add = (n) => { const old = names.find((x) => low(x) === low(n)); if (!old) names.push(tidy(n)); return old ?? tidy(n); };
  const sources = files.map((f) => {
    const place = (from) => { const at = /^\d+$/.test(String(from)) ? Number(from) - 1 : f.headings.findIndex((h) => low(h) === low(from)); if (at < 0 || at >= f.headings.length) throw new Error(`${f.name} has no column “${from}”, only ${f.headings.join(", ")}`); return at; };
    // A name in one column here and in two there: ["First name", "Surname"] are joined in this order.
    const given = Object.entries(f.columns ?? {}).map(([n, from]) => [n, [from].flat().map(place)]);
    const taken = new Set(given.flatMap(([, at]) => at)), rest = f.headings.map((h, at) => [h, [at]]).filter(([h, [at]]) => tidy(h) && !taken.has(at));
    const map = [...given, ...rest].sort((a, b) => a[1][0] - b[1][0]).map(([n, at]) => [add(n), at]), twice = map.map(([n]) => n).find((n, i, all) => all.indexOf(n) !== i); if (twice) throw new Error(`${f.name} would fill “${twice}” twice: say with columns which one it is`);
    return { ...f, map };
  });
  const keys = [key].flat().filter(Boolean).map((k) => names.find((n) => low(n) === low(k)) ?? (() => { throw new Error(`there is no column “${k}”, only ${names.join(", ")}`); })());
  if (!keys.length) throw new Error("key is the column that says which lines belong together, such as [\"Mail\"]");
  for (const f of sources) for (const k of keys) if (!f.map.some(([n]) => n === k)) throw new Error(`${f.name} has no “${k}”: say with columns which of ${f.headings.join(", ")} it is`);

  if (!sources[right - 1]) throw new Error(`right is the number of one of the ${files.length} files`);
  sources.unshift(...sources.splice(right - 1, 1));
  const all = new Map(), odd = []; let loose = 0;
  for (const f of sources) f.lines.forEach((line, i) => {
    if (!line.some((x) => tidy(x))) return;
    const got = new Map(), wrong = []; for (const [n, at] of f.map) { const words = at.map((k) => tidy(line[k])).filter(Boolean).join(" "); if (!words) continue; const t = typed(n, words, f); if (t.bad) { wrong.push(`${n} in ${f.name}: ${t.bad}`); got.set(n, words); } else got.set(n, t.v); }
    const parts = keys.map((k) => keyOf(got.get(k))), id = parts.every(Boolean) ? parts.join("\u0001") : `\u0000${loose++}`, who = keys.map((k) => got.get(k) ?? "?").join(" "), row = all.get(id);
    if (id[0] === "\u0000") wrong.push(`${f.name}, line ${i + 2} has no ${keys.join(" or ")}`);
    if (!row) { all.set(id, { id, who, values: got, from: new Map([...got.keys()].map((n) => [n, f.name])), files: [f.name], odd: wrong }); return; }
    if (row.files.includes(f.name)) wrong.push(`twice in ${f.name}`); else row.files.push(f.name);
    for (const [n, v] of got) {
      const was = row.values.get(n); if (was === undefined) { row.values.set(n, v); row.from.set(n, f.name); continue; }
      if (!agree(was, v)) wrong.push(`${n}: ${shown(was)} (${row.from.get(n)}), ${shown(v)} (${f.name})`);
    }
    row.odd.push(...wrong);
  });
  const rows = [...all.values()], alone = rows.filter((r) => r.files.length < sources.length && r.id[0] !== "\u0000"), close = [];
  if (alone.length <= CLOSE) for (const [i, a] of alone.entries()) for (const b of alone.slice(i + 1)) if (!a.files.some((f) => b.files.includes(f)) && perhapsSame(a.id, b.id)) { close.push(`${a.who} (${a.files.join(", ")}) and ${b.who} (${b.files.join(", ")})`); a.odd.push(`perhaps the same as ${b.who}`); b.odd.push(`perhaps the same as ${a.who}`); }
  for (const r of rows) for (const o of r.odd) if (!o.startsWith("perhaps the same")) odd.push(`${r.who}: ${o}`);
  const missing = sources.map((f) => ({ f, list: rows.filter((r) => !r.files.includes(f.name)).map((r) => r.who) })).filter((m) => m.list.length);
  return {
    names: [...names, "In", "Does not fit"], rows: rows.map((r) => [...names.map((n) => r.values.get(n) ?? ""), r.files.join(", "), r.odd.join("; ")]),
    said: [`${rows.length} rows from ${sources.map((f) => `${f.name} (${f.lines.filter((l) => l.some((x) => tidy(x))).length})`).join(", ")}; ${rows.filter((r) => r.files.length === sources.length).length} are in all of them`,
      odd.length ? `Does not fit (${odd.length}; ${sources[0].name} counts): ${some(odd)}` : "Nothing contradicts", close.length ? `Perhaps the same with a slip, left apart: ${some(close)}` : "", ...missing.map((m) => `Not in ${m.f.name} (${m.list.length}): ${some(m.list, 10)}`)].filter(Boolean).join(". "),
  };
}
