// A folder or file that is spoken of is often heard a little differently: "Mum's seventieth" came as "Mum70th", and 21 s went into searching the
// disk (hall, 27 Dec 2026). So a name that is not there is answered with the names that are, the likest first. Nothing is guessed: Claude chooses.
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { oneForm } from "./file-names.js";

const SMALL = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), TENS = "- - twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const inWords = (n) => (n < 20 ? SMALL[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? SMALL[n % 10] : "") : String(n));
/** Only the sounds that count: no accents, signs, spaces or endings of files; numbers as words. */
const plain = (s) => oneForm(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\.\w{1,5}$/, "").replace(/(\d+)(?:st|nd|rd|th)?/g, (all, n) => inWords(+n)).replace(/ieth\b/g, "y").replace(/[^\p{L}\p{N}]/gu, "");
const pairs = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const p = s.slice(i, i + 2); m.set(p, (m.get(p) ?? 0) + 1); } return m; };

/** 0 to 1: how much of the two names is the same. */
export function alike(a, b) {
  const x = plain(a), y = plain(b); if (!x || !y) return 0; if (x === y) return 1;
  const p = pairs(x), q = pairs(y); let same = 0; for (const [k, n] of p) same += Math.min(n, q.get(k) ?? 0);
  return (2 * same) / Math.max(1, x.length + y.length - 2);
}

const LIKE = 0.4, MOST = 5, PLACES = ["Documents", "Desktop", "Downloads"];
/** What is there instead of `path`: up to five names, the likest first, from its own folder and from Documents, Desktop and Downloads. */
export function nearNames(path, { home, folders = false } = {}) {
  const want = basename(path), dirs = [...new Set([dirname(path), ...(home ? PLACES.map((p) => join(home, p)) : [])])].filter((d) => existsSync(d)), out = [];
  for (const d of dirs) { let list = []; try { list = readdirSync(d); } catch { continue; } // a folder that may not be read
    for (const n of list) { if (n.startsWith(".")) continue; const s = alike(want, n); if (s < LIKE) continue; const at = join(d, n); try { if (folders && !statSync(at).isDirectory()) continue; } catch { continue; } out.push({ at, s }); } }
  return out.sort((a, b) => b.s - a.s).slice(0, MOST).map((o) => o.at);
}
/** The words for an answer: "folder not found: X; there is: Y". */
export const notThere = (what, path, opts) => { const near = nearNames(path, opts); return `error: ${what} not found: ${path}${near.length ? `. Perhaps misheard; there is: ${near.join(" | ")}` : ""}`; };
