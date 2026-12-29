// How wide the columns of a table on a TextEdit page are, and how wide its window opens. textutil gives a column the width of its longest word or less, and TextEdit
// opens the page in a window of 575 points: words broke in the middle ("Approximatel-y", Porto, 29 Dec 2026). Here each column holds its longest word, short
// texts stay on one line, and what is left goes to the columns with the most to say.
const TWIPS = 20, PAD = 14, SLACK = 6; // points: padding, border and margin of a cell; and a little more than the words need
export const VIEW = { least: 620, most: 940, high: 560, edge: 30 };
const NARROW = 60, LONGEST = 260; // a column is not narrower than this; a longer text goes over several lines
const WIDE = /[mwMW@%—]/, SLIM = /[iljtfrI.,:;'’!|()[\] ]/, BIG = /[A-Z€£$&0-9–]/;
/** About how wide a text is in Helvetica 12, in points; bold is a tenth more. */
export const wide = (text, bold = false) => { let n = 0; for (const c of text) n += c.codePointAt(0) > 0x2e80 ? 12.5 : WIDE.test(c) ? 10.6 : SLIM.test(c) ? 3.9 : BIG.test(c) ? 8.2 : 6.7; return n * (bold ? 1.1 : 1); };

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const bare = (html) => html.replace(/<br\b[^>]*>/gi, " ").replace(/<[^>]+>/g, "").replace(/&(\w+);/g, (m, k) => ENT[k] ?? "x").replace(/&#\w+;/g, "x").replace(/\s+/g, " ").trim();
/** The tables of a page as rows of texts, or [] for one whose rows are not all alike (cells over several columns, a table in a table). */
export function tablesIn(html) {
  return [...String(html).matchAll(/<table\b[^>]*>([^]*?)<\/table>/gi)].map(([, t]) => {
    const rows = [...t.matchAll(/<tr\b[^>]*>([^]*?)<\/tr>/gi)].map(([, r]) => [...r.matchAll(/<(t[hd])\b[^>]*>([^]*?)<\/t[hd]>/gi)].map(([, k, c]) => ({ text: bare(c), bold: k.toLowerCase() === "th" })));
    return /<table\b|\b(?:col|row)span=/i.test(t) || !rows.length || rows.some((r) => r.length !== rows[0].length) ? [] : rows;
  });
}
/** The widths of the columns in points, without their padding, for a window that is at most `most` wide. */
export function widthsOf(rows, most = VIEW.most) {
  const cols = rows[0].map((_, i) => rows.map((r) => r[i])), room = most - VIEW.edge - cols.length * PAD;
  const word = cols.map((c) => Math.max(NARROW, ...c.flatMap(({ text, bold }) => text.split(/[\s–—-]/).map((w) => wide(`${w}–`, bold) + SLACK))));
  const line = cols.map((c, i) => Math.max(word[i], Math.min(LONGEST, Math.max(...c.map(({ text, bold }) => wide(text, bold) + SLACK)))));
  const sum = (l) => l.reduce((a, b) => a + b, 0), need = sum(word), like = sum(line);
  if (like <= room) return line;
  if (need >= room) return word.map((w) => (w * room) / need); // more words than the screen is wide: all give a little
  return word.map((w, i) => w + ((line[i] - w) * (room - need)) / (like - need));
}
/** The page's RTF with its columns and the size of its window. `like`: the whole page, when this is only its beginning: it is seen growing, and its columns
 *  and its window must not change on the way. */
export function laidOut(rtf, html, like = html) {
  const all = tablesIn(like).map((t) => (t.length ? widthsOf(t) : null));
  const rows = [...String(html).matchAll(/<table\b[^]*?<\/table>/gi)].flatMap(([t], i) => (t.match(/<tr\b/gi) ?? []).map(() => all[i]));
  if (!all.some(Boolean)) return rtf;
  let n = 0;
  const out = rtf.replace(/\\trowd\b[^]*?(?=\\pard\b)/g, (head) => {
    const w = rows[n++]; let c = 0, x = 0, at = 0;
    if (!w || (head.match(/\\clwWidth\d+/g) ?? []).length !== w.length) return head;
    return head.replace(/\\clwWidth\d+/g, () => `\\clwWidth${Math.round(w[c++] * TWIPS)}`).replace(/\\cellx\d+/g, () => `\\cellx${Math.round((at += (w[x++] ?? 0) + PAD) * TWIPS)}`);
  });
  const widest = Math.max(...all.filter(Boolean).map((w) => w.reduce((a, b) => a + b + PAD, VIEW.edge)));
  const view = Math.round(Math.min(VIEW.most, Math.max(VIEW.least, widest)) * TWIPS);
  return out.replace(/\\deftab\d+/, (m) => `\\vieww${view}\\viewh${VIEW.high * TWIPS}\\viewkind0\n${m}`);
}
