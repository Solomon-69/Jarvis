// The words of a slide as they come from a model, brought into the one form the drawing knows, before anything is made. A field under another name
// ("value" for "n", rows as { Height: "3 km" }) is understood; what cannot be shown is said, so that nothing is ever lost without a word.
const LIMITS = { grid: ["points", 2, 8], photos: ["photos", 1, 8], facts: ["rows", 1, 10], numbers: ["numbers", 1, 4], points: ["points", 1, 7], photo: ["points", 0, 5], sources: ["lines", 1, 40] };
const COMMON = ["kind", "title", "label", "section"], KNOWS = {
  cover: ["subtitle", "by", "photo"], grid: ["points", "intro", "so"], photo: ["photo", "caption", "points", "so"], photos: ["photos"], facts: ["rows", "photo"],
  numbers: ["numbers", "so"], quote: ["text", "by"], points: ["points", "caption", "so"], sources: ["lines"],
};
const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === "" ? [] : [v]);
const str = (v) => (v === undefined || v === null ? "" : typeof v === "object" ? "" : String(v)).trim();
const first = (o, ...names) => { for (const n of names) if (str(o?.[n])) return str(o[n]); return ""; };
const KEYS = { head: ["head", "heading", "title", "name"], text: ["text", "body", "description", "value"], n: ["n", "number", "value", "figure"], what: ["text", "label", "caption", "description"] };
const loose = (o, ...known) => (o && typeof o === "object" && !Array.isArray(o) ? Object.keys(o).filter((k) => !known.flat().includes(k)) : []);

function kindOf(s) {
  const kind = str(s.kind).toLowerCase();
  if (kind === "points" && s.photo) return "photo"; // points beside a photo
  return kind || (s.photos ? "photos" : s.rows ? "facts" : s.numbers ? "numbers" : s.lines ? "sources" : s.quote ? "quote" : s.photo ? "photo" : "points");
}

/** A slide that becomes another kind keeps what the new kind can show. */
export function turned(slide, set) {
  const kind = str(set?.kind).toLowerCase();
  if (!kind || kind === kindOf(slide) || !Object.hasOwn(KNOWS, kind)) return { ...slide, ...set };
  return { ...Object.fromEntries(Object.entries(slide).filter(([k]) => [...COMMON, ...KNOWS[kind]].includes(k))), ...set };
}
/** Photos sent as points ({ photo, head, text }) are photos with words under them. */
const asPhotos = (s) => (list(s.photos).length || !list(s.points).some((p) => p?.photo) ? s : { ...s, points: undefined, photos: s.points.map((p) => ({ photo: p?.photo, caption: str(p?.caption) || [first(p, ...KEYS.head), first(p, ...KEYS.text)].filter(Boolean).join(": ") || str(p) })) });

/** One slide: { slide, wrong: ["…"] }. */
export function tidy(raw) {
  const wrong = [], sent = raw && typeof raw === "object" ? raw : { title: str(raw) }, kind = kindOf(sent), s = kind === "photos" ? asPhotos(sent) : sent;
  if (!Object.hasOwn(KNOWS, kind)) return { slide: s, wrong: [`there is no kind ${kind} (${Object.keys(KNOWS).join(", ")})`] };
  const at = (v) => { if (v === undefined || v === null) return undefined; if (Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)) return v; wrong.push(`at has to be [across, down], both from 0 to 1, not ${JSON.stringify(v)}`); return undefined; };
  const photo = (v) => { if (v === undefined || v === null || v === "") return undefined; if (typeof v === "string") return v.trim() || undefined; if (v.data) return v; wrong.push("photo has to be words, best the name of a Wikipedia article"); return undefined; };
  const point = (p) => {
    if (typeof p !== "object" || !p) return { head: "", text: str(p) };
    const q = { head: first(p, ...KEYS.head), text: first(p, ...KEYS.text), at: kind === "photo" ? at(p.at) : undefined, photo: kind === "grid" ? photo(p.photo) : undefined }, more = loose(p, KEYS.head, KEYS.text, "at", kind === "grid" ? "photo" : []);
    if (more.length) wrong.push(`a point does not know ${more.join(", ")}`);
    if (!q.head && !q.text) wrong.push("a point has no words");
    return q;
  };
  const rows = (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v) : list(v).map((r) => (Array.isArray(r) ? r : typeof r === "string" ? [r.slice(0, r.indexOf(":")), r.slice(r.indexOf(":") + 1)] : [first(r, ...KEYS.head), first(r, ...KEYS.text)]))).map((r) => r.map(str));
  const got = {
    kind, title: str(s.title), label: str(s.label), section: str(s.section) || undefined, subtitle: str(s.subtitle) || undefined, by: str(s.by) || undefined, so: str(s.so), intro: str(s.intro), caption: str(s.caption),
    photo: photo(s.photo), text: first(s, "text", "quote"), points: list(s.points).map(point), rows: rows(s.rows),
    photos: list(s.photos).map((p) => (typeof p === "string" ? { photo: photo(p), caption: "" } : { photo: photo(p?.photo ?? p?.name), caption: first(p, "caption", "text") })),
    numbers: list(s.numbers).map((q) => (typeof q === "object" && q ? { n: first(q, ...KEYS.n), text: first(q, ...KEYS.what.filter((k) => k !== "value")) } : { n: str(q), text: "" })), lines: list(s.lines ?? s.sources ?? (kind === "sources" ? s.points : undefined)).map(str),
  };
  const extra = Object.keys(s).filter((k) => ![...COMMON, ...KNOWS[kind], ...(kind === "quote" ? ["quote"] : []), ...(kind === "sources" ? ["sources", "points"] : [])].includes(k) && list(s[k]).length);
  if (extra.length) wrong.push(`${kind} does not show ${extra.join(", ")}: it knows ${KNOWS[kind].join(", ")}`);
  if (!got.title && !["cover", "quote", "sources"].includes(kind)) wrong.push("the title is missing");
  if (kind === "quote" && !got.text) wrong.push("text is missing");
  if (kind === "photo" && !got.photo) wrong.push("photo is missing");
  const [name, least, most] = LIMITS[kind] ?? [];
  if (name && (got[name].length < least || got[name].length > most)) wrong.push(`${name}: ${got[name].length} given, ${least} to ${most} are possible`);
  if (got.rows.some((r) => r.length < 2 || !r[0] || !r[1])) wrong.push('rows are [["name", "what is known"], …]');
  if (got.numbers.some((q) => !q.n)) wrong.push('numbers are [{ n: "1,500", text: "what it counts" }, …]');
  const keep = new Set([...COMMON, ...KNOWS[kind]]);
  return { slide: Object.fromEntries(Object.entries(got).filter(([k, v]) => keep.has(k) && (Array.isArray(v) ? v.length : v))), wrong: [...new Set(wrong)] };
}
