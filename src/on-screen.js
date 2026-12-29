// Are these words on the screen? The words of a wait, looked for in a window's tree as a reader sees it: without the item numbers in front of
// every line ("25" is not found in "1925 button"), a bare number only as a whole number, and "# 25" (how a heading is shown to the model) as a heading.
const LINE = /^(\s*)\d+ /gm;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const withoutNumbers = (tree) => String(tree).replace(LINE, "$1");

/** What to look for: a pattern for a bare number, else the words. */
function wanted(words) {
  const heading = /^#+ +(.+)$/.exec(words.trim()), said = heading ? heading[1] : words;
  if (/^\s*\d+(?:[.,:]\d+)*\s*$/.test(said)) return new RegExp(`${heading ? "^\\s*heading\\b.*" : ""}(?<![\\d.,:])${esc(said.trim())}(?![\\d]|[.,:]\\d)`, "m");
  return heading ? new RegExp(`^\\s*heading\\b.*${esc(said)}`, "m") : said;
}

/** Spaces that look like one and are another (a French "26 301" has a narrow one), and marks that nobody sees. */
const SPACES = /[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, UNSEEN = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const seenAs = (s) => String(s).replace(UNSEEN, "").replace(SPACES, " ");
/** A number of a million or more, or one written with spaces: its groups stand with spaces, commas, points or apostrophes, as the app likes. */
const GROUPED = /^\s*(?:\d{1,3}(?:[ ,.'’]\d{3}){2,}|\d{1,3}(?: \d{3})+)\s*$/;

/** The same words in another dress, or one of several ("DESCEND|SURFACE|RESULT", as in read). A wait for them ended after 3 s and more with the words on the
 * screen, and Claude had to look again (28 and 29 Dec 2026). */
function isThereOtherwise(tree, words) {
  const text = seenAs(withoutNumbers(tree)), said = seenAs(words);
  if (GROUPED.test(said)) return new RegExp(`(?<![\\d.,:])${said.trim().split(/[ ,.'’]/).join("[ ,.'’]?")}(?![\\d]|[.,:]\\d)`, "m").test(text);
  if (said.includes("|")) { const each = said.split("|").map((w) => w.trim()); return each.length > 1 && each.every((w) => w.length > 1) && each.some((w) => isOnScreen(tree, w)); }
  return said !== words || text !== withoutNumbers(tree) ? text.includes(said) : false;
}

export function isOnScreen(tree, words) {
  const text = withoutNumbers(tree), w = wanted(String(words));
  if (typeof w !== "string") return w.test(text) || (/^#/.test(words) && text.includes(words)); // a page may really say "# 25"
  // The words as the raw tree has them count too: a step may name a line with its number.
  return text.includes(w) || String(tree).includes(w) || (!/^#/.test(words) && isThereOtherwise(tree, String(words)));
}
