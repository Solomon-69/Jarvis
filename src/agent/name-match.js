// Which of the names on the screen was said. Recognisers hear short names wrongly ("fork" as "four", "raw" as "roar"), and people say them
// loosely ("wifi", "pull request"), so a name is compared as written, as one word, and as it sounds. A close second makes it unclear, and a
// name that sends, deletes or buys has to be heard as it is written: a guess never presses those.
const plain = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").replace(/^(?:the|a|an) (?=\S)/, "").trim();
const one = (s) => s.replace(/ /g, "");
const single = (s) => s.replace(/(\p{L}{3,}?)(?:es|s)\b/gu, "$1");
export const RISKY = /\b(?:send|delete|remove|erase|trash|discard|don t save|dont save|buy|order|pay|purchase|checkout|post|publish|submit|unsubscribe|log ?out|sign ?out|reset|empty|confirm|transfer|supprimer|envoyer|acheter|payer|publier)\b/;

/** How a word sounds, roughly: vowels only at the start, letters that sound alike as one. */
export function sound(s) {
  let t = one(plain(s)).replace(/^(?:kn|gn|wr|ps)/, (m) => m[1]).replace(/^wh/, "w").replace(/ph/g, "f").replace(/x/g, "ks").replace(/(?:tch|ch|sch|sh|tion|sion|dg|j|g(?=[eiy]))/g, "%").replace(/th|ght/g, "t").replace(/ck/g, "k")
    .replace(/c(?=[eiy])/g, "s").replace(/[cqg]/g, "k").replace(/z/g, "s").replace(/v/g, "f").replace(/b/g, "p").replace(/d/g, "t").replace(/m/g, "n");
  const first = /^[aeiouy]/.test(t) ? "a" : "";
  t = t.replace(/[aeiouyhw]/g, "").replace(/(.)\1+/g, "$1");
  return first + t;
}

/** Steps from one word to the other, a swap of neighbours counted as one. */
export function steps(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const NEVER = /\b(?:not|no|never|dont|don t|cannot|cant|ne pas|sans|jamais)\b/;
const PAIRS = ["show hide", "on off", "in out", "up down", "next previous", "next back", "forward back", "left right", "top bottom", "expand collapse", "increase decrease", "enable disable", "open close", "start stop", "start end", "add remove", "more less", "more fewer", "first last", "undo redo", "import export", "upload download", "accept decline", "accept reject", "accept except", "before after", "larger smaller", "bigger smaller", "maximize minimize", "ascending descending", "login logout", "afficher masquer", "activer desactiver", "ouvrir fermer", "suivant precedent", "ajouter supprimer"].map((p) => p.split(" "));
const TURNS = /^(?:un|dis|de|in|im|non)(?=\p{L}{3})/u;
/** The two names mean the opposite of each other ("Allow", "Don't Allow"; "Connect", "Disconnect"; "Show …", "Hide …"): however alike they look, one is never pressed for the other. */
export function opposed(said, name) {
  const a = plain(said), b = plain(name), x = a.split(" "), y = b.split(" ");
  if (NEVER.test(a) !== NEVER.test(b)) return true;
  const only = (u, v) => u.filter((w) => !v.includes(w)), p = only(x, y), q = only(y, x);
  if (PAIRS.some(([m, n]) => (p.includes(m) && q.includes(n)) || (p.includes(n) && q.includes(m)))) return true;
  const turned = (u, v) => u.some((w) => TURNS.test(w) && v.includes(w.replace(TURNS, "")));
  return turned(p, q) || turned(q, p);
}
const near = (a, b) => (a || b ? 1 - steps(a, b) / Math.max(a.length, b.length) : 0);

/** 0 to 1: how well the words said fit this name. */
export function fit(said, name) {
  const a = plain(said), b = plain(name);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const x = one(a), y = one(b);
  if (x === y) return 0.98;
  if (single(a) === single(b)) return 0.95;
  if (opposed(said, name)) return 0;
  if (RISKY.test(b) || RISKY.test(a)) return 0;
  if (b.startsWith(`${a} `) && b.length < a.length + 28) return 0.9 - Math.min(0.1, (b.length - a.length) / 280);
  if (a.length > 3 && ` ${b} `.includes(` ${a} `) && b.length < a.length + 28) return 0.8;
  if (y.length > 3 && a.startsWith(`${b} `) && a.length < b.length + 10) return 0.78; // "click Library please"
  const sa = sound(a), sb = sound(b), written = near(x, y), heard = sa === sb ? (sa.length > 1 ? 1 : 0.8) : near(sa, sb);
  return Math.min(0.88, written * 0.55 + heard * 0.45);
}
const ENOUGH = 0.66, APART = 0.07, SURE = 0.88;

/** The name meant, of `names`: { name, score } or { unclear: [names] } or null. The same name twice counts once. */
export function bestName(said, names) {
  const all = [...new Map(names.filter(Boolean).map((n) => [plain(n), n])).values()].map((name) => ({ name, score: fit(said, name) })).sort((a, b) => b.score - a.score);
  const [first, second] = all;
  if (!first || first.score < ENOUGH) return null;
  if (second && first.score < 0.93 && first.score - second.score < APART) return { unclear: [first.name, second.name] };
  // "Download" and "Downloads", heard badly: which of the two cannot be told.
  const longer = first.score < SURE && all.slice(1).find((o) => o.score > first.score - 0.2 && (plain(o.name).startsWith(plain(first.name)) || plain(first.name).startsWith(plain(o.name))));
  return longer ? { unclear: [first.name, longer.name] } : first;
}
