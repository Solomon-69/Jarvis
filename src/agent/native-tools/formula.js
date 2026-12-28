// Works out the formulas of an Excel file here, so that a sum is right the moment a number under it was changed, and not only once Excel has opened the
// file. What it does not know is never guessed: it throws Unknown, and the caller says that Excel will work that one out.
export class Unknown extends Error {}
/** An error that Excel itself would show in the cell, such as #DIV/0!. */
export class CellError extends Error { constructor(code) { super(code); this.code = code; } }

const TOKEN = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)(?![\w:!])|"((?:[^"]|"")*)"|(#(?:N\/A|DIV\/0!|REF!|VALUE!|NAME\?|NUM!|NULL!))|((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\d_.]*)!)?(\$?[a-z]{1,3}\$?\d+(?::\$?[a-z]{1,3}\$?\d+)?|\$?[a-z]{1,3}:\$?[a-z]{1,3}|\$?\d+:\$?\d+)(?![\p{L}\d_.(!])|([\p{L}_][\p{L}\d_.]*)(\s*\()?|(<>|<=|>=|[-+*/^&=<>%(),;]))/iuy;
export const columnOf = (s) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
export const letters = (n) => (n > 26 ? letters(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));
const END = 1_048_576, WIDE = 16_384;

/** "$B$2:C9", "A:A", "3:3" as { c1, r1, c2, r2 }, the smaller ends first. */
export function areaOf(ref) {
  const [a, b = a] = ref.replaceAll("$", "").split(":"), at = (s, last) => { const m = /^([a-z]*)(\d*)$/i.exec(s); return { c: m[1] ? columnOf(m[1]) : last ? WIDE : 1, r: m[2] ? Number(m[2]) : last ? END : 1 }; };
  const p = at(a, false), q = at(b, true);
  return { c1: Math.min(p.c, q.c), r1: Math.min(p.r, q.r), c2: Math.max(p.c, q.c), r2: Math.max(p.r, q.r) };
}

/** A formula copied so many rows down and columns to the right: "$" stays, words in quotes stay. */
export const shift = (f, down, right) => f.replace(/"(?:[^"]|"")*"|'(?:[^']|'')+'!|(?<![\p{L}\d_.$:])(\$?)([a-z]{1,3}|\d+):(\$?)([a-z]{1,3}|\d+)(?![\p{L}\d_.(!:])|(?<![\p{L}\d_.$])(\$?)([a-z]{1,3})(\$?)(\d+)(?![\p{L}\d_.(!])/giu, (all, f1, one, f2, two, fc, c, fr, r) => {
  const whole = (fix, w) => (fix ? `$${w}` : /\d/.test(w) ? String(Number(w) + down) : letters(columnOf(w) + right));
  if (one) return `${whole(f1, one)}:${whole(f2, two)}`;
  if (!c) return all;
  const col = columnOf(c) + (fc ? 0 : right), row = Number(r) + (fr ? 0 : down);
  return col < 1 || row < 1 ? "#REF!" : `${fc}${letters(col)}${fr}${row}`;
});

function tokens(f) {
  const out = []; TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < f.trimEnd().length) {
    const from = TOKEN.lastIndex, m = TOKEN.exec(f); if (!m) throw new Unknown(f.slice(from, from + 20));
    const [, num, str, err, sheet, ref, name, call, op] = m;
    out.push(num !== undefined ? { k: "value", v: Number(num) } : str !== undefined ? { k: "value", v: str.replaceAll('""', '"') } : err ? { k: "error", v: err.toUpperCase() }
      : ref ? { k: "ref", area: areaOf(ref), one: !ref.includes(":"), sheet: sheet ? sheet.slice(0, -1).replace(/^'|'$/g, "").replaceAll("''", "'") : null }
        : name ? (call ? { k: "call", v: name.toUpperCase().replace(/^_XLFN\./, "") } : /^(?:true|false)$/i.test(name) ? { k: "value", v: /^true$/i.test(name) } : { k: "name", v: name }) : { k: "op", v: op });
  }
  return out;
}

const POWER = { "=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1, "&": 2, "+": 3, "-": 3, "*": 4, "/": 4, "^": 5 };
/** The formula as a tree. `names`: what the file's own names stand for (name in small letters -> formula). */
export function parse(formula, names = new Map(), deep = 0) {
  const list = tokens(formula.replace(/^=/, "")); let i = 0;
  const is = (v) => list[i]?.k === "op" && list[i].v === v, need = (v) => { if (!is(v)) throw new Unknown(formula.slice(0, 40)); i++; };
  function one() {
    const t = list[i++]; if (!t) throw new Unknown(formula.slice(0, 40));
    let node;
    if (t.k === "op" && (t.v === "-" || t.v === "+")) return { k: "sign", minus: t.v === "-", of: tail(one()) };
    if (t.k === "op" && t.v === "(") { node = level(1); need(")"); }
    else if (t.k === "call") {
      const args = []; if (is(")")) i++; else for (;;) { args.push(is(",") || is(";") || is(")") ? { k: "value", v: null } : level(1)); if (is(")")) { i++; break; } if (is(";")) i++; else need(","); }
      node = { k: "call", v: t.v, args };
    } else if (t.k === "name") { const to = names.get(t.v.toLowerCase()); if (!to || deep > 4) throw new Unknown(t.v); node = parse(to, names, deep + 1); }
    else if (t.k === "op") throw new Unknown(formula.slice(0, 40)); else node = t;
    return tail(node);
  }
  const tail = (node) => { while (is("%")) { i++; node = { k: "percent", of: node }; } return node; };
  function level(from) {
    let left = one();
    while (list[i]?.k === "op" && POWER[list[i].v] >= from) { const op = list[i++].v; left = { k: "two", op, a: left, b: level(POWER[op] + 1) }; }
    return left;
  }
  const tree = level(1); if (i < list.length) throw new Unknown(formula.slice(0, 40));
  return tree;
}

/** All areas a tree looks at. */
export const looksAt = (t) => (t.k === "ref" ? [t] : [t.of, t.a, t.b, ...(t.args ?? [])].filter(Boolean).flatMap(looksAt));

const num = (v) => { if (v === null || v === "") { if (v === "") throw new CellError("#VALUE!"); return 0; } if (typeof v === "boolean") return Number(v); if (typeof v === "number") return v; const n = Number(String(v).trim()); if (Number.isNaN(n) && /\d/.test(v)) throw new Unknown("a number written as words"); if (!String(v).trim() || Number.isNaN(n)) throw new CellError("#VALUE!"); return n; };
const word = (v) => (v === null ? "" : typeof v === "boolean" ? String(v).toUpperCase() : typeof v === "number" ? String(Number(v.toPrecision(15))) : v), truth = (v) => (typeof v === "string" ? (() => { throw new CellError("#VALUE!"); })() : Boolean(v));
const kind = (v) => (typeof v === "number" ? 0 : typeof v === "string" ? 1 : 2);
function compare(a, b) {
  if (a === null) a = typeof b === "string" ? "" : typeof b === "boolean" ? false : 0; if (b === null) b = typeof a === "string" ? "" : typeof a === "boolean" ? false : 0;
  if (kind(a) !== kind(b)) return kind(a) - kind(b);
  if (typeof a === "string") { a = a.toLowerCase(); b = b.toLowerCase(); } else if (typeof a === "number" && Math.abs(a - b) <= 1e-15 * Math.abs(a)) return 0;
  return typeof a === "string" ? a.localeCompare(b) : a < b ? -1 : a > b ? 1 : 0;
}
const OPS = { "=": (c) => c === 0, "<>": (c) => c !== 0, "<": (c) => c < 0, ">": (c) => c > 0, "<=": (c) => c <= 0, ">=": (c) => c >= 0 };
const like = (s) => new RegExp(`^${s.replace(/~([*?~])|([.+^${}()|[\]\\])|(\*)|(\?)/g, (_, plain, special, many, one) => (plain ? `\\${plain}` : special ? `\\${special}` : many ? "[^]*" : one ? "[^]" : ""))}$`, "i");
/** What SUMIF and COUNTIF ask: 5, ">5", "<>done", "Coff*". */
function test(rule) {
  if (typeof rule === "boolean") return (v) => v === rule;
  const [, op = "=", rest] = /^(<>|<=|>=|=|<|>)?([^]*)$/.exec(String(rule ?? 0)), n = rest.trim() !== "" && !Number.isNaN(Number(rest)) ? Number(rest) : null, not = op === "<>";
  if (n !== null) return (v) => (typeof v === "number" ? OPS[op](compare(v, n)) : (op === "=" || not) && (typeof v === "string" && v.trim() !== "" && Number(v) === n) !== not);
  if (/^[\d.,/:\s-]*\d[\d.,/:\s-]*[%€$£]?$/.test(rest)) throw new Unknown("a day or an amount as a rule");
  if (op !== "=" && !not) return (v) => typeof v === "string" && OPS[op](compare(v, rest));
  const re = like(rest); return (v) => (rest === "" ? v === null || v === "" : typeof v === "string" && re.test(v)) !== not;
}
export function round(v, digits, how = Math.round) {
  const s = String(Number(Math.abs(v).toPrecision(15))); if (s.includes("e")) return Math.abs(v) < 1 ? 0 : v;
  return Math.sign(v) * Number(`${how(Number(`${s}e${digits}`))}e${-digits}`) || 0;
}

/** The value of a tree. `cell(sheet, column, row)` gives a value (null: empty) or throws CellError; `used(sheet)` its last { c, r }. */
export function work(tree, { cell, used, sheet }) {
  const cut = (t) => { const on = t.sheet ?? sheet, end = used(on); return { on, ...t.area, c2: Math.min(t.area.c2, end.c), r2: Math.min(t.area.r2, end.r) }; };
  const grid = (t) => { if (t.k !== "ref") { const v = go(t); return [[v]]; } const a = cut(t), out = []; for (let r = a.r1; r <= a.r2; r++) { const row = []; for (let c = a.c1; c <= a.c2; c++) row.push(cell(a.on, c, r)); out.push(row); } return out; };
  /** Two areas side by side, cell by cell: the second as large as the first, however far the sheet is filled. */
  const beside = (t, of) => { if (t.k !== "ref" || of.k !== "ref") throw new Unknown("areas"); const a = cut(of), on = t.sheet ?? sheet, out = []; for (let r = a.r1; r <= a.r2; r++) for (let c = a.c1; c <= a.c2; c++) out.push(cell(on, t.area.c1 + c - a.c1, t.area.r1 + r - a.r1)); return out; };
  /** Numbers as SUM takes them: in an area only what is a number, given by itself also "3" and TRUE. */
  const numbers = (args) => args.flatMap((t) => (t.k === "ref" ? grid(t).flat().filter((v) => typeof v === "number") : [num(go(t))]));
  const all = (args) => args.flatMap((t) => grid(t).flat()), sum = (l) => { const s = l.reduce((a, b) => a + b, 0); return Math.abs(s) < 1e-15 * l.reduce((a, b) => a + Math.abs(b), 0) ? 0 : s; };
  const middle = (l) => { if (!l.length) throw new CellError("#DIV/0!"); return sum(l) / l.length; };
  /** The cells of `of` where every pair of area and rule fits. */
  const where = (of, pairs) => { const fits = pairs.map(([a, rule]) => { const t = test(go(rule)); return beside(a, pairs[0][0]).map(t); }); return beside(of, pairs[0][0]).filter((_, k) => fits.every((f) => f[k])); };
  const twos = (l) => { if (!l.length || l.length % 2) throw new Unknown("pairs"); return Array.from({ length: l.length / 2 }, (_, k) => [l[2 * k], l[2 * k + 1]]); }, only = (l) => l.filter((v) => typeof v === "number");
  const truths = (a) => { const l = all(a).filter((v) => v !== null && typeof v !== "string"); if (!l.length) throw new CellError("#VALUE!"); return l; };
  const find = (what, l) => { const re = typeof what === "string" ? like(what) : null, t = re ? (v) => typeof v === "string" && re.test(v) : (v) => v !== null && compare(v, what) === 0, k = l.findIndex(t); if (k < 0) throw new CellError("#N/A"); return k; };
  const exact = (t) => { if (!t || truth(go(t))) throw new Unknown("a search for the nearest"); };
  const FN = {
    SUM: (a) => sum(numbers(a)), AVERAGE: (a) => middle(numbers(a)), MIN: (a) => Math.min(...(numbers(a).length ? numbers(a) : [0])), MAX: (a) => Math.max(...(numbers(a).length ? numbers(a) : [0])),
    COUNT: (a) => only(all(a)).length, COUNTA: (a) => all(a).filter((v) => v !== null).length, COUNTBLANK: (a) => all(a).filter((v) => v === null || v === "").length,
    SUMIF: ([a, rule, of = a]) => sum(only(where(of, [[a, rule]]))), AVERAGEIF: ([a, rule, of = a]) => middle(only(where(of, [[a, rule]]))), COUNTIF: ([a, rule]) => where(a, [[a, rule]]).length,
    SUMIFS: ([of, ...l]) => sum(only(where(of, twos(l)))), COUNTIFS: (l) => where(l[0], twos(l)).length,
    SUMPRODUCT: (a) => sum(a.map((t) => beside(t, a[0]).map((v) => (typeof v === "number" ? v : 0))).reduce((x, y) => x.map((v, k) => v * y[k]))),
    IF: ([c, yes, no]) => (truth(go(c)) ? (yes ? go(yes) ?? 0 : true) : no ? go(no) ?? 0 : false), IFERROR: ([a, b]) => { try { return go(a) ?? 0; } catch (e) { if (e instanceof CellError) return go(b); throw e; } },
    AND: (a) => truths(a).every(Boolean), OR: (a) => truths(a).some(Boolean), NOT: ([a]) => !truth(go(a)),
    ROUND: ([a, d]) => round(num(go(a)), num(go(d))), ROUNDUP: ([a, d]) => round(num(go(a)), num(go(d)), Math.ceil), ROUNDDOWN: ([a, d]) => round(num(go(a)), num(go(d)), Math.floor),
    ABS: ([a]) => Math.abs(num(go(a))), INT: ([a]) => Math.floor(num(go(a))), SQRT: ([a]) => { const v = num(go(a)); if (v < 0) throw new CellError("#NUM!"); return Math.sqrt(v); }, POWER: ([a, b]) => num(go(a)) ** num(go(b)),
    MOD: ([a, b]) => { const x = num(go(a)), y = num(go(b)); if (!y) throw new CellError("#DIV/0!"); return x - y * Math.floor(x / y); },
    PMT: ([r, n, p, f, t]) => { const [i, k, now, then, start] = [r, n, p, f, t].map((x) => (x ? num(go(x)) : 0)); if (!k) throw new CellError("#NUM!"); return i ? (-i * (now * (1 + i) ** k + then)) / ((1 + i * (start ? 1 : 0)) * ((1 + i) ** k - 1)) : -(now + then) / k; },
    VLOOKUP: ([what, a, c, near]) => { exact(near); const g = grid(a), k = num(go(c)); const row = g[find(go(what), g.map((r) => r[0]))]; if (k < 1 || k > row.length) throw new CellError("#REF!"); return row[k - 1] ?? 0; },
    MATCH: ([what, a, how]) => { exact(how); return find(go(what), grid(a).flat()) + 1; }, INDEX: ([a, r, c]) => { const g = grid(a), i = num(go(r)), k = c ? num(go(c)) : 0, one = g.length === 1 && !c; if (i < 1 || (c && k < 1)) throw new Unknown("a whole row"); const v = one ? g[0][i - 1] : g[i - 1]?.[c ? k - 1 : 0]; if (v === undefined) throw new CellError("#REF!"); return v ?? 0; },
    CONCATENATE: (a) => a.map((t) => word(go(t))).join(""), CONCAT: (a) => all(a).map(word).join(""), LEN: ([a]) => word(go(a)).length, UPPER: ([a]) => word(go(a)).toUpperCase(), LOWER: ([a]) => word(go(a)).toLowerCase(), TRIM: ([a]) => word(go(a)).trim().replace(/ +/g, " "),
  };
  function go(t) {
    if (t.k === "value") return t.v;
    if (t.k === "error") throw new CellError(t.v);
    if (t.k === "ref") { if (!t.one) throw new Unknown("an area where one cell belongs"); return cell(t.sheet ?? sheet, t.area.c1, t.area.r1); }
    if (t.k === "sign") return t.minus ? -num(go(t.of)) : go(t.of);
    if (t.k === "percent") return num(go(t.of)) / 100;
    if (t.k === "call") { if (!Object.hasOwn(FN, t.v)) throw new Unknown(t.v); return FN[t.v](t.args); }
    const a = go(t.a), b = go(t.b);
    if (t.op === "&") return word(a) + word(b);
    if (OPS[t.op]) return OPS[t.op](compare(a, b));
    const x = num(a), y = num(b); if (t.op === "/" && !y) throw new CellError("#DIV/0!");
    const v = t.op === "+" ? x + y : t.op === "-" ? x - y : t.op === "*" ? x * y : t.op === "/" ? x / y : x ** y;
    if (!Number.isFinite(v)) throw new CellError("#NUM!");
    return (t.op === "+" || t.op === "-") && Math.abs(v) < 1e-15 * Math.max(Math.abs(x), Math.abs(y)) ? 0 : v;
  }
  const v = go(tree); if (typeof v === "number" && !Number.isFinite(v)) throw new CellError("#NUM!");
  return v ?? 0;
}
