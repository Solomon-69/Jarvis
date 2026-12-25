// Words of a request against the names in a map: lower case, without endings, with what people say for what a menu calls it.
const STOP = new Set("a an the to of in on at for from with and or then it its is are be that this these those my me i you your please can could would want need just now up out into onto by as so but not do does make get go open show tell put let some any all one two new using use jarvis hey app called named which what who how when where there here have has them they he she we us le la les de des du et un une dans sur pour".split(" "));
const SAME = [["find", "search", "look", "locate"], ["bigger", "larger", "zoom", "enlarge", "increase"], ["smaller", "shrink", "decrease"], ["delete", "remove", "trash", "clear"], ["picture", "image", "photo", "photograph"],
  ["save", "export", "download"], ["pdf", "export"], ["jpeg", "export"], ["settings", "preferences", "options"], ["bold", "font"], ["italic", "font"], ["colour", "color"], ["turn", "rotate"], ["copy", "duplicate"], ["mail", "email", "message"],
  ["film", "movie", "video", "clip"], ["song", "track", "music"], ["folder", "directory"], ["price", "cheap", "cheapest", "dearest", "expensive"], ["sort", "order", "arrange"], ["basket", "cart", "bag"], ["fill", "colour"], ["undo", "back"],
  ["replace", "change", "substitute"], ["chart", "graph"], ["sheet", "table", "spreadsheet"], ["line", "row"], ["split", "trim", "cut"], ["window", "screen"], ["bookmark", "favourite", "favorite"], ["directions", "route", "way"], ["hide", "remove"]];
const same = new Map();
for (const g of SAME) for (const w of g) same.set(stem(w), new Set([...(same.get(stem(w)) ?? []), ...g.map(stem)]));

export function stem(w) {
  const s = w.toLowerCase();
  return s.length > 4 ? s.replace(/(?:ing|ed|es|s)$/, "").replace(/(.)\1$/, "$1").replace(/e$/, "") : s.length > 3 ? s.replace(/s$/, "") : s;
}

export const tokens = (text) => String(text ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^\p{L}\d]+/u).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

/** The words that count in a request: each with 1, each word that means the same with 0.6. */
export function wanted(text) {
  const m = new Map();
  for (const t of tokens(text)) { m.set(t, 1); for (const o of same.get(t) ?? []) if (!m.has(o)) m.set(o, 0.6); }
  return m;
}

/** How well a name fits: the words they share, less for the words of the name that were not said. */
export function score(want, name) {
  const t = tokens(name);
  if (!t.length) return 0;
  let hit = 0;
  for (const w of t) hit += want.get(w) ?? 0;
  return hit ? hit - 0.12 * (t.length - Math.ceil(hit)) : 0;
}

/** The best `n` of `list` for the request, in their own order of worth. */
export const best = (want, list, nameOf, n) => list.map((x, i) => ({ x, i, s: score(want, nameOf(x)) })).filter((e) => e.s > 0.3).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, n).map((e) => e.x);
