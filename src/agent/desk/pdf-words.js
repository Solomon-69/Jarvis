// "Save the letter to Ivo as a PDF called Letter on my desktop": which document, which name, which folder. Every word has to be understood; with a
// second request, some of the pages or a folder that is still to be made the sentence goes to Claude.
import { asked } from "./say.js";

const PLACES = { desktop: "~/Desktop", document: "~/Documents", documents: "~/Documents", download: "~/Downloads", downloads: "~/Downloads" };
const PLACE = "(?:the |my )?(desktop|documents?|downloads?)(?: folder)?", IN = "(?:on|in|into|to|onto|inside)", WORD = "[\\p{L}\\p{N}](?:(?! (?:as|in|on|into|pdf)\\b)[\\p{L}\\p{N}'&_ -]){0,40}?", END = "(?=$|,| and | called | named | as | under | with )";
const PUT = "(?:,? (?:and |then )*(?:put|save|store|keep|leave) (?:it|that|the pdf|the file)(?= ))?,? ";
const FOLDERS = [
  new RegExp(`${PUT}${IN} (?:the |a |my )?folder (?:called |named )?(${WORD})(?: ${IN} ${PLACE})?${END}`, "iu"),
  new RegExp(`${PUT}${IN} (?:the|my) (?!(?:desktop|documents?|downloads?) folder)(${WORD}) folder(?: ${IN} ${PLACE})?${END}`, "iu"),
  new RegExp(`${PUT}()${IN} ${PLACE}${END}`, "iu"),
];
const REPLACE = /,? (?:and )?(?:replace|overwrite|write over) (?:the )?(?:old|existing|previous|last)(?: one| version| file| pdf)?$/i;
const NAME = /,? (?:and )?(?:(?:call|name) (?:it|that|the pdf|the file)|(?:called|named|titled)|(?:under|with|by) the name(?: of)?|(?:save it )?as(?! (?:an? |the )?(?:pdf|word|page)\b)(?! an? )) (.+)$/i;
const MORE = /,|\b(?:and|then) (?:then |also )?(?:send|email|mail|share|print|open|close|show|tell|write|make|put|delete|attach|upload|add|move|copy|read|let|give|start|save|export)\b/i;
const PDF = "(?:an? |the )?pdf(?: file| document| version| copy)?";
const SHAPES = [
  new RegExp(`^(?:save|export|store|turn|convert|print|make|change|have|get)(?: (.+?))? (?:as|to|into|in) ${PDF}$`, "i"), new RegExp(`^(?:make|create|save|export|generate|give me|get me) ${PDF} (?:of|from|out of) (.+)$`, "i"),
  new RegExp(`^(?:make|turn) (.+?) ${PDF}$`, "i"), new RegExp(`^i(?: need| want|'d like| would like)(?: to have)? (.+?) (?:as|in) ${PDF}$`, "i"),
];
const HERE = /^(?:it|this|that|this one|(?:this|that|the current|the open) [\p{L} ]{2,20}|the (?:document|doc|file|page|web ?page|website|window)|what(?:'s| is) (?:open|in front|on the screen))$/iu;
const PART = /\b(?:all|both|every|each|everything|two|three|four|first|second|last|only|some|half|selected|selection|attachments?|pages? \d+|them|these|those)\b| and /i;

// "In the same folder as the letters", "in the folder where they are": no name, only Claude knows which one (bills, 27 Dec 2026: "there is no folder same").
const NO_NAME = /^(?:same|this|that|these|those|its|their|other|right|usual|current|first|last|old|new|next|where|with|which|it|they|i|we|you|of|from|for)\b/i, BESIDE = /\b(?:same (?:place|folder|spot)|next to|beside|alongside|together with|where (?:the|it|they|i|we|you|my))\b/i;

/** { doc?, name?, folder? } or null. `folder`: a path, or { named, in? }. */
export function pdfWords(said) {
  let t = asked(said), folder = null, name = null;
  if (!/\bpdf\b/i.test(t) || /\bnew folder\b|["“”]/i.test(t) || BESIDE.test(t)) return null;
  t = t.replace(REPLACE, "");
  for (const re of FOLDERS) {
    const m = re.exec(t);
    if (!m) continue;
    if (m[1] && NO_NAME.test(m[1].trim())) return null;
    const at = PLACES[m[2]?.toLowerCase()];
    folder = m[1] ? { named: m[1].trim(), ...(at && { in: at }) } : at;
    t = `${t.slice(0, m.index)}${t.slice(m.index + m[0].length)}`.trim();
    break;
  }
  // "called Deep Lakes, in my documents, in the folder Lake project": the place stands before its folder, and is no part of the name.
  const at = folder?.named && !folder.in ? new RegExp(`,? ${IN} ${PLACE}(?=$|,)`, "i").exec(t) : null;
  if (at) { folder = { ...folder, in: PLACES[at[1].toLowerCase()] }; t = `${t.slice(0, at.index)}${t.slice(at.index + at[0].length)}`.trim(); }
  const n = NAME.exec(t);
  if (n && !/\b(?:as|to|into) (?:an? )?pdf$/i.test(n[1])) {
    name = n[1].replace(/\.pdf$/i, "").trim(); t = t.slice(0, n.index);
    if (!name || name.length > 80 || MORE.test(name) || /^(?:it|this|that)$/i.test(name)) return null;
  }
  t = t.replace(/[\s,]+$/, "");
  const m = SHAPES.map((re) => re.exec(t)).find(Boolean);
  if (!m) return null;
  let doc = (m[1] ?? "").trim();
  if (HERE.test(doc)) doc = "";
  if (PART.test(doc) || MORE.test(doc) || doc.split(" ").length > 7) return null;
  doc = doc.replace(/^(?:the|my|that|an?) /i, "").replace(/^[\p{L}]+ (?:called|named) /iu, "");
  return { ...(doc && { doc }), ...(name && { name }), ...(folder && { folder }) };
}
