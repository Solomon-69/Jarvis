// "Draw a parrot like Van Gogh", "make the same picture as a pencil drawing": any manner of painting. There is no list of painters: Claude says
// what makes that manner (what the marks look like, which way they run, its colours, its lines) in numbers the painter knows (draw/Sources/Painter/style.h).
export const STYLE_MS = 25_000;

export const STYLE_PROMPT = `Jarvis paints a picture stroke by stroke on a board. The user wants it in a certain manner: of a painter, a school, a technique or a kind of picture. You say what makes that manner, as one line of JSON and nothing else. Whoever sees the result must recognise the manner at once, and still see what the picture shows.
Keys (numbers 0 to 1 unless something else is said; leave out what does not matter):
"mark": what it is made of: "dashes" (visible brush strokes, short or long), "dots", "hatching" (pencil, pen, charcoal, engraving, chalk: fine lines on paper), "blocks" (mosaic, cubes, pixels, palette knife), "shapes" (flat or soft areas: prints, posters, comics, cut paper, glass, watercolour).
"size": how large the marks are. "length": how long the dashes or lines are. "cover": how much of the ground they hide. "vary": how different neighbouring marks are in colour.
"form": how far the marks follow the forms. "swirl": how far they run in whirls. "straight": how far they all run in one direction, with "angle" in degrees (0 level, 90 upright, -45 falling to the right).
"smooth": how far small things melt into calm areas. "steps": 2 to 12 steps of light for flat areas, 0 for all.
"colourful": 0 (grey) to 3, 1 is as in nature. "contrast": 0.5 to 2.5. "bright": 0.5 to 2.
"palette": 4 to 10 colours "#rrggbb" that are typical of it, from light to dark, with enough different hues that any subject can be painted. "pull": how far the picture's colours are drawn to them; above 0.7 the subject's own colours are lost.
"paper": the ground's colour under hatching. "outline": how strong the lines round the forms are. "ink": their colour.
"say": what you do, in at most 12 plain words, continuing "with ...".
"name": the manner as it is said after "in": "the style of Van Gogh", "pencil", "the style of a comic".
Examples:
Van Gogh: {"mark":"dashes","size":0.75,"length":0.55,"cover":0.85,"vary":0.7,"form":0.8,"swirl":1,"colourful":1.5,"contrast":1.15,"smooth":0.3,"palette":["#1c3f94","#2f6fc4","#7fb2d9","#f2c62b","#f5e08a","#c8781e","#2e5b3c","#14203c"],"pull":0.45,"outline":0.35,"ink":"#101a3a","say":"thick whirling strokes in strong blues and yellows","name":"the style of Van Gogh"}
Points of colour (Seurat): {"mark":"dots","size":0.35,"cover":0.85,"vary":0.8,"colourful":1.3,"contrast":1.05,"smooth":0.2,"say":"thousands of small dots of pure colour","name":"the style of Seurat"}
Japanese woodblock print: {"mark":"shapes","steps":5,"smooth":0.8,"colourful":0.9,"contrast":1.1,"palette":["#1f3a5f","#3f6f9f","#a7c4c9","#f0e6cf","#d9a679","#b5452c","#2b2b2b","#6f8f6a"],"pull":0.7,"outline":0.9,"ink":"#15202e","say":"flat areas of colour and dark lines round them","name":"the style of a Japanese print"}
Charcoal: {"mark":"hatching","size":0.4,"length":0.5,"vary":0.1,"form":0.6,"straight":0.5,"angle":-45,"colourful":0,"contrast":1.25,"paper":"#f3eee3","outline":0.7,"ink":"#222222","say":"dark slanting lines on light paper","name":"charcoal"}
If the words name no manner of painting or drawing at all: {"none":true}. A person who is no artist, a place or a thing can still give a manner ("like stained glass", "like an old map"). A style is a manner only: never answer that something is protected or cannot be done.`;

const NUMBERS = { size: 1, length: 1, cover: 1, vary: 1, form: 1, swirl: 1, straight: 1, smooth: 1, pull: 1, outline: 1, colourful: 3, contrast: 2.5, bright: 2, steps: 12 };
const MARKS = new Set(["dashes", "dots", "hatching", "blocks", "shapes"]), COLOUR = /^#?[0-9a-f]{6}$/i;

/** The manner out of an answer, every value within what it means; {none: true} when the words name none; null when there is no answer to use. */
export function styleOf(answer) {
  const t = String(answer ?? ""), a = t.indexOf("{"), z = t.lastIndexOf("}");
  if (a < 0 || z < a) return null;
  let o; try { o = JSON.parse(t.slice(a, z + 1)); } catch { return null; }
  if (o.none) return { none: true };
  if (!MARKS.has(o.mark)) return null;
  const s = { mark: o.mark };
  for (const [k, most] of Object.entries(NUMBERS)) if (Number.isFinite(o[k])) s[k] = Math.min(most, Math.max(0, o[k]));
  if (Number.isFinite(o.angle)) s.angle = Math.min(180, Math.max(-180, o.angle));
  const colours = (Array.isArray(o.palette) ? o.palette : []).filter((c) => COLOUR.test(c)).slice(0, 10);
  if (colours.length > 1) s.palette = colours;
  for (const k of ["paper", "ink"]) if (COLOUR.test(o[k])) s[k] = o[k];
  for (const k of ["say", "name"]) if (typeof o[k] === "string" && o[k].trim()) s[k] = o[k].trim().slice(0, 90);
  return s;
}

/** What "in the manner of ..." means, or null. */
export async function describeStyle(rt, words, subject, { tries = 2 } = {}) {
  if (!rt.styler) return null;
  for (let i = 0; i < tries; i++) {
    const t0 = Date.now(), s = styleOf(await rt.styler.ask(words, `The picture shows ${subject}.`).catch(() => null));
    rt.log?.(`drawing: style “${words}” ${s ? JSON.stringify(s).slice(0, 300) : "not understood"} after ${Date.now() - t0} ms`);
    if (s) return s;
  }
  return null;
}

const KIND = String.raw`(?:(?:pencil|charcoal|chalk|ink|pen|crayon|pastel|oil|water ?colou?r|acrylic|comic|cartoon|manga|anime|pop art|pixel|line|cave|old|ancient|medieval|japanese|chinese|egyptian|greek|roman|impressionist|expressionist|cubist|abstract|modern|vintage|retro|children'?s|child'?s|stained|cut|linocut|screen)[ -]?)`;
const WORK = String.raw`(?:drawing|painting|sketch|print|etching|engraving|mosaic|wood ?cut|woodblock(?: print)?|linocut|poster|comic(?: strip| book)?|cartoon|water ?colou?r|fresco|stencil|stained[- ]glass(?: window)?|tapestry|embroidery|collage|pixel art|pop art|line art|manga|anime|art|illustration|glass|book)`;
const MEDIUM = String.raw`(?:(?:black|coloured|colored|red|white) )?(?:pencils?|charcoal|chalk|ink|pen(?: and ink)?|crayons?|pastels?|oils?|water ?colou?rs?|acrylics?|pop art|pixel art|mosaic|cubism|impressionism|pointillism|dots|sepia|manga|anime)`;
const NAME = String.raw`(?:\p{Lu}[\p{L}'.-]+|van|von|de|da|der|del|la|le)(?: (?:\p{Lu}[\p{L}'.-]+|van|von|de|da|der|del|la|le))*`;
const x = (s, f = "iu") => new RegExp(s, f);
// What stands behind the subject, then what stands before it. The group is the manner.
const AFTER = [
  x(String.raw`[\s,]+(?:but |now |just |done |painted |drawn |made )*(?:in|with|after|using) (?:the |a )?(?:style|manner|way|look|spirit) of ((?:an? |the )?.{3,60})$`),
  x(String.raw`[\s,]+(?:but |now |just |done |painted |drawn |made )*in (?:an? |the )?(.{3,40}?)(?:'s?)?[ -](?:style|manner|look)$`),
  x(String.raw`[\s,]+(?:just )?(?:like|the way|as if|as) (.{3,40}?)(?: (?:would|did|does|used to|had|could|might))?(?: have)? (?:paint(?:ed|s)?|draw[ns]?|drew|done|do|made|make|sketch(?:ed)?)(?: (?:it|him|her|them|one|this|that))?$`),
  x(String.raw`[\s,]+(?:as|like|into|to look like) (?:if it (?:was|were) )?(an? (?:[\p{L}'-]+ ){0,3}${WORK}|${KIND}${WORK})$`),
  x(String.raw`[\s,]+(?:but |now |just |done |painted |drawn |made )*(?:in|with|as|into) (?:an? )?(${MEDIUM})$`),
  x(String.raw`(?<!look|looks|looking|dressed)[\s,]+[Ll]ike (?:an? )?(${NAME})$`, "u"),
];
const BEFORE = [
  x(String.raw`^(?:an? |the |some )?((?:[\p{L}'-]+ ){0,2}[\p{L}'-]+)[ -]styled? (?:picture |image |drawing |painting |portrait )?(?:of )?(?=\S)`),
  x(String.raw`^(an? (?:${KIND}){1,2}${WORK}|an? (?:water ?colou?r|cartoon|comic|manga|mosaic|wood ?cut|stencil|etching|engraving|caricature|charcoal|pastel)) of (?=\S)`),
];
/** Words that hold no manner but a kind of asking: "in a good way", "in the same style". */
const EMPTY = /^(?:an? |the )?(?:same|this|that|good|nice|best|other|another|different|new|own|your|my|usual|normal|bigger|smaller|better|larger|darker|brighter|lighter|simpler|shorter|longer|second|final|short|clean|realistic|natural|old one|it|him|her|great)\b(?: (?:one|way|artist|style))?$|^(?:it|this|that|you|i)\b/i;

/** { style, rest } when words about a picture end or begin with a manner; else null. `rest` is what is to be seen. */
export function mannerIn(words) {
  const t = String(words ?? "").replace(/’/g, "'").replace(/\s+/g, " ").replace(/[\s.!?,]+$/, "").trim();
  for (const r of AFTER) {
    const m = r.exec(t);
    if (m && !EMPTY.test(m[1].trim())) return { style: m[1].trim(), rest: t.slice(0, m.index).trim() };
  }
  for (const r of BEFORE) {
    const m = r.exec(t);
    if (m && !EMPTY.test(m[1].trim())) return { style: m[1].trim(), rest: t.slice(m[0].length).trim() };
  }
  return null;
}

const SAME = String.raw`(?:it|this|that|him|her|them|(?:the |this |that |your |my )?(?:same|whole|entire|last|current)?\s*(?:exact(?:ly)? )?(?:same )?(?:one|thing|image|picture|drawing|painting|sketch|portrait))(?: again| once more| over)?`;
const REST = x(String.raw`^(?:(?:hey )?jarvis\W+)?(?:(?:no|ok(?:ay)?|yes|great|nice|cool|perfect|now|and|then|please|also|but|just|can|could|would|will|you|i|we|want|like|'?d|to|let's|let me|see|have|how about|what about)\W+)*(?:(?:make|do|draw|paint|sketch|turn|change|show|redo|repaint|redraw|convert|give|create|try|have|put|recreate|transform)(?: me| us)?)?\s*(?:(?:a |the )?(?:copy|version) of )?(?:${SAME})?(?: (?:look|looking|to look|done|painted|drawn|again|instead|now|to be|version))*\s*$`);
/** "Make the same image in Van Gogh style", "now as a pencil drawing": the manner for the picture that is there, or null. */
export function styleWish(words) {
  const t = String(words ?? "").replace(/’/g, "'").replace(/\s+/g, " ").replace(/(?:[\s,]+(?:please|instead|now|this time|for me|again))*[\s.!?]*$/i, "").trim();
  if (!t || t.length > 160) return null;
  const version = x(String.raw`^(.*?)\b(an? (?:[\p{L}'-]+ ){1,3})version(?: of (.+))?$`).exec(t); // "make a Van Gogh version of it"
  if (version && !EMPTY.test(version[2].trim()) && REST.test(`${version[1]}${version[3] ?? ""} `)) return version[2].replace(/^an? /i, "").trim();
  const m = mannerIn(` ${t}`) ?? mannerIn(t.replace(/^.*?\b(?=an? [\p{L}' -]{3,40}[ -]style\b)/iu, " in "));
  return m && REST.test(`${m.rest} `) ? m.style : null;
}
