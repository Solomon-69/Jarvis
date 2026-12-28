// A long list summed up: a line for each group (region, product), a column for each value of another (month), sums at the edge as formulas.
// "Turnover for every month by region" is one call. The largest falls and rises from one column to the next are told, because that is what is asked next.
const round = (n) => Math.round(n * 1e6) / 1e6, words = (l) => l.join(" "), text = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
const byName = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
const letter = (n) => (n >= 26 ? letter(Math.floor(n / 26) - 1) : "") + String.fromCharCode(65 + (n % 26));
const MOST = 1500, WIDE = 200, TOLD = 9000;

/** rows: the list; at(name): the place of a column. of: what is added up, left out: the lines are counted. */
export function pivot(rows, { rows: groups, across, of }, at, { bold, boldMoney }) {
  const names = [groups ?? []].flat(); if (!names.length) throw new Error('pivot needs rows: ["Region"], across: "Month" (may be left out) and of: "Turnover" (left out: lines are counted)');
  const keys = names.map(at), col = across ? at(across) : null, sum = of ? at(of) : null;
  if (sum !== null && rows.some((r) => typeof r[sum] !== "number" && r[sum] !== "")) throw new Error(`“${of}” has to be a number (as: "money")`);
  const what = of ?? "Lines", heads = col === null ? [what] : [...new Set(rows.map((r) => r[col]))].sort(byName), lines = new Map();
  if (heads.length > WIDE) throw new Error(`${across} has ${heads.length} different values, too many for columns: put it into rows`);
  for (const r of rows) {
    const key = JSON.stringify(keys.map((k) => r[k])), line = lines.get(key) ?? lines.set(key, { is: keys.map((k) => r[k]), v: heads.map(() => 0) }).get(key);
    line.v[col === null ? 0 : heads.indexOf(r[col])] += sum === null ? 1 : Number(r[sum]) || 0;
  }
  if (lines.size > MOST) throw new Error(`that makes ${lines.size} lines, at most ${MOST}: take fewer groups`);
  const list = [...lines.values()].sort((a, b) => a.is.map((x, i) => byName(x, b.is[i])).find((d) => d) ?? 0), first = keys.length, end = first + heads.length - 1, last = list.length + 1, edge = col !== null;
  const add = (l) => round(l.reduce((a, b) => a + b, 0)), down = heads.map((_, k) => add(list.map((l) => l.v[k])));
  const body = list.map((l, i) => [...l.is, ...l.v.map(round), ...(edge ? [{ f: `SUM(${letter(first)}${i + 2}:${letter(end)}${i + 2})`, v: add(l.v), style: boldMoney }] : [])]);
  const foot = [{ v: "Total", style: bold }, ...names.slice(1).map(() => ""), ...[...down, ...(edge ? [add(down)] : [])].map((v, k) => ({ f: `SUM(${letter(first + k)}2:${letter(first + k)}${last})`, v, style: boldMoney }))];
  const steps = list.flatMap((l) => l.v.slice(1).map((v, k) => ({ d: round(v - l.v[k]), said: `${words(l.is)}, ${heads[k]} to ${heads[k + 1]}: ${text(l.v[k])} to ${text(v)} (${v >= l.v[k] ? "+" : ""}${text(v - l.v[k])})` }))).sort((a, b) => a.d - b.d);
  const told = [[...names, ...heads, ...(edge ? ["Total"] : [])], ...body, foot].map((r) => r.map((c) => (c && typeof c === "object" ? (typeof c.v === "number" ? text(c.v) : c.v) : typeof c === "number" ? text(c) : c)).join(" | ")).join("\n");
  return {
    table: [[...names, ...heads.map(String), ...(edge ? ["Total"] : [])], ...body, foot], kinds: [...names.map(() => null), ...heads.map(() => (sum === null ? null : "money")), "money"],
    said: `${list.length} lines${edge ? `, ${heads.length} columns` : ""}, all together ${text(add(down))}${steps.length > 5 ? `.\nLargest falls from one column to the next: ${steps.slice(0, 3).map((s) => s.said).join("; ")}.\nLargest rises: ${steps.slice(-3).reverse().map((s) => s.said).join("; ")}` : ""}.\n${told.length > TOLD ? `${told.slice(0, TOLD)}\n… (cut)` : told}\n`,
  };
}
