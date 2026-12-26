// "Make a box with a lid in Onshape, 10 by 6 by 4 centimetres", "make it 2 centimetres taller": the shape and its sizes, without a model.
import { SHAPES } from "./shapes.js";

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, sixteen: 16, twenty: 20, "twenty-four": 24, thirty: 30, forty: 40, fifty: 50, sixty: 60, eighty: 80, hundred: 100, a: 1, half: 0.5 };
const N = `(\\d+(?:[.,]\\d+)?|${Object.keys(NUM).filter((w) => w !== "a").join("|")})`, U = "(millimet(?:er|re)s?|mm|centimet(?:er|re)s?|cm|inch(?:es)?|in|met(?:er|re)s?|m)";
const val = (s) => NUM[s] ?? Number(String(s).replace(",", "."));
const unit = (u) => (!u ? null : /^(?:mm|milli)/.test(u) ? 1 : /^(?:cm|centi)/.test(u) ? 10 : /^in/.test(u) ? 25.4 : 1000);
const CALLED = { length: "long|length", width: "wide|width|across", height: "tall|high|height", depth: "deep|depth", thickness: "thick|thickness", diameter: "diameter|across|wide", wall: "walls?", teeth: "teeth|tooth", bore: "bore|hole|shaft", hole: "holes?", side: "sides?|wide|big", slot: "slot", module: "module" };

/** The sizes in these words for a shape, in millimetres. */
function sizesIn(t, shape) {
  const kind = SHAPES[shape], out = {}; let rest = t;
  const by = new RegExp(`${N}(?: ?${U})?(?: by | x | times )${N}(?: ?${U})?(?:(?: by | x | times )${N}(?: ?${U})?)?`).exec(rest);
  if (by) { const last = by[6] ?? by[4] ?? by[2]; [[by[1], by[2]], [by[3], by[4]], [by[5], by[6]]].forEach(([n, u], i) => { if (n && kind.order[i]) out[kind.order[i]] = val(n) * (unit(u ?? last) ?? 10); }); rest = rest.replace(by[0], " "); }
  for (const key of Object.keys(kind.sizes)) {
    const w = CALLED[key]; if (!w || key in out) continue;
    const m = new RegExp(key === "teeth" ? `${N} (?:teeth|tooth)` : `${N}(?: ?${U})?[ -](?:${w})\\b`).exec(rest) ?? (key === "teeth" ? null : new RegExp(`\\b(?:${w})(?: of| is| to| at)? ${N}(?: ?${U})?`).exec(rest));
    if (m) { out[key] = key === "teeth" ? val(m[1]) : val(m[1]) * (unit(m[2]) ?? (key === "module" || /wall|thick|hole|bore/.test(key) ? 1 : 10)); rest = rest.replace(m[0], " "); }
  }
  if (shape === "box" && !/\blid\b/.test(t)) out.lid = 0;
  if (!Object.keys(out).some((k) => k !== "lid")) { const m = new RegExp(`${N} ?${U}\\b`).exec(rest); if (m) out[kind.order[0]] = val(m[1]) * unit(m[2]); }
  return out;
}
const plain = (s) => String(s).toLowerCase().replace(/[,;.!?]+(?=\s|$)/g, " ").replace(/(\d)-(?=[a-z])/g, "$1 ").replace(/\s+/g, " ").trim();
const shapeIn = (t) => Object.keys(SHAPES).find((k) => SHAPES[k].names.test(t)) ?? null;

/** { shape, sizes } of a request that names Onshape and one of the shapes, or null. */
/** "… and email it": there is more to do than the model. */
const AND_MORE = /\b(?:and|then) (?:then )?(?:e-?mail|mail|send|share|export|print|download|save|post|open|show|tell|put|add (?!a (?:lid|hole)|walls)|copy|rename|call)\b/;
export function modelWanted(said) {
  const t = plain(said);
  if (!/\bon ?shape\b/.test(t) || !/\b(?:make|create|build|design|model|draw|generate|new)\b/.test(t)) return null;
  if (AND_MORE.test(t)) return null;
  const shape = shapeIn(t); // two different things, or a thing with more to it, need somebody who thinks
  if (!shape || /\b(?:then|engrave|logo|text|with (?!(?:a |its )?lid|\d|walls?|holes?|a hole|teeth|sides?|a (?:diameter|height|width|bore|wall)|(?:one|two|three|four|five|six|eight|ten|twelve|sixteen|twenty|thirty|forty)\b))\b/.test(t)) return null;
  return { shape, sizes: sizesIn(t, shape) };
}

/** The new sizes after "make it 2 centimetres taller", "make it 12 cm high", "twice as wide", "10 percent bigger", or null. `now`: { shape, sizes }. */
export function modelChanged(said, now) {
  const t = plain(said).replace(/^(?:please|now|ok(?:ay)?|and) /, ""), kind = now && SHAPES[now.shape];
  if (!kind || AND_MORE.test(t) || !/^(?:make|change|set|give) (?:it|its|the|that)\b/.test(t)) return null;
  const which = (w) => (/tall|high|low|short/.test(w) && (w !== "shorter" || !kind.long) ? kind.tall : /wide|narrow/.test(w) ? kind.wide : /long|short|deep/.test(w) ? kind.long ?? kind.tall : /thick|thin/.test(w) ? ("wall" in now.sizes ? "wall" : "thickness" in now.sizes ? "thickness" : null) : null);
  const less = (w) => /low|short|narrow|thin|small/.test(w), next = { ...now.sizes }, keep = /teeth|lid/;
  let m;
  if ((m = new RegExp(`${N}(?: ?${U})? (taller|higher|lower|shorter|wider|narrower|longer|deeper|thicker|thinner)\\b`).exec(t))) { const k = which(m[3]); if (!k) return null; next[k] = +(now.sizes[k] + (less(m[3]) ? -1 : 1) * val(m[1]) * (unit(m[2]) ?? 10)).toFixed(3); return next[k] > 0 ? next : null; }
  if ((m = /\b(twice|three times|half) (?:as |the )?(tall|high|wide|long|deep|thick|big|large|size)\b/.exec(t)) || (m = /\b(\d+) ?(?:%|percent) (bigger|larger|smaller)\b/.exec(t))) {
    const f = { twice: 2, "three times": 3, half: 0.5 }[m[1]] ?? 1 + (less(m[2]) ? -1 : 1) * Number(m[1]) / 100, k = which(m[2]);
    for (const x of k ? [k] : Object.keys(next)) if (!keep.test(x)) next[x] = +(next[x] * f).toFixed(3);
    return f > 0 ? next : null;
  }
  const lid = now.shape === "box" && /\b(?:with|add|give it) (?:a |its )?lid\b/.test(t) ? { lid: 1 } : {}, set = sizesIn(t, now.shape);
  delete set.lid;
  return Object.keys(set).length || lid.lid ? { ...next, ...set, ...lid } : null;
}
