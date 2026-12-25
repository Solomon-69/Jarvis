// A test list in Markdown -> tests. Each category is a heading "## 6. Finder and files" with a table: | ID | Test | Say this | Passes when | Lane |.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const cells = (line) => line.split("|").slice(1, -1).map((c) => c.trim());
const ROW = /^\|\s*(\d+)\.(\d+)\s*\|/;

/** @returns {{id: string, cat: string, test: string, say: string, passes: string, lane: string, last: boolean}[]} */
export function parseList(md) {
  const names = new Map(), out = [];
  for (const line of md.split(/\r?\n/)) {
    const h = /^##\s+(\d+)\.\s+(.+)$/.exec(line);
    if (h) names.set(h[1], h[2].trim());
    const m = ROW.exec(line);
    if (!m) continue;
    const [id, test, say, passes, lane = ""] = cells(line);
    if (say && passes) out.push({ id, cat: `${m[1]}. ${names.get(m[1]) ?? "Tests"}`, test: test.replace(/\s*\(run last\)/i, ""), say: fit(say), passes, lane, last: /run last/i.test(line) });
  }
  return out;
}
/** What a test makes in Calendar is called "Jarvis Test", so that deleting it again never meets an event of the person's own. */
const fit = (say) => say.replace(/^Add Test (?=tomorrow|today)/, "Add Jarvis Test ").replace(/^Delete the Test events/, "Delete the Jarvis Test events");

const ASK = /^(?:(?:hey |ok )?jarvis,?\s*)?(?:please\s+)?(?:(re-?)?(?:test|run)|(continue|carry on with|go on with))\b[^\n]*?["“]([^"”\n]+\.md)["”](?:\s+in\s+(?:my\s+)?(.+?))?[.:]?\s*$/i;
/** "Jarvis, test everything in "Mac test list.md" in Documents/Jarvis Test." with the rules under it -> what to run, or null. */
export function suiteAsked(words, home = homedir()) {
  const [first, ...rest] = String(words).trim().split("\n"), m = ASK.exec(first.trim());
  if (!m || !/\b(?:everything|all|tests?|list|continue|carry on|go on|categor\w+)\b/i.test(first)) return null;
  const at = (m[4] ?? "Documents/Jarvis Test").replace(/^~\//, "").replace(/["“”]/g, "").trim();
  const dir = [join(home, at), join(home, "Documents", at)].find((d) => existsSync(join(d, m[3])));
  const only = /\bcategor(?:y|ies)\s+((?:\d+(?:\s*(?:,|and|to|-)\s*)?)+)/i.exec(first), tests = /\btests?\s+(\d+\.\d+(?:\s*(?:,|and)\s*\d+\.\d+)*)/i.exec(first);
  return { dir: dir ?? null, file: m[3], rules: rest.join("\n").trim(), goOn: !!m[2], cats: only ? numbers(only[1]) : null, ids: tests ? tests[1].split(/\s*(?:,|and)\s*/) : null };
}
function numbers(s) {
  const out = [];
  for (const part of s.split(/\s*(?:,|and)\s*/)) { const [a, b] = part.split(/\s*(?:to|-)\s*/).map(Number); for (let i = a; i <= (b || a); i++) if (i) out.push(i); }
  return out;
}
export const readList = (ask) => parseList(readFileSync(join(ask.dir, ask.file), "utf8")).filter((t) => (!ask.cats || ask.cats.includes(Number(t.id.split(".")[0]))) && (!ask.ids || ask.ids.includes(t.id)));

/** The recipes in a painting file: headings "## 1. Sunset over a lake" with what is under them. */
export function parseRecipes(md) {
  return md.split(/^(?=## )/m).map((part) => ({ m: /^## (\d+)\. (.+)$/m.exec(part), part })).filter((x) => x.m).map(({ m, part }) => ({ n: Number(m[1]), title: m[2].trim(), text: part.trim() }));
}
export const recipesIn = (ask) => { const m = /["“]([^"”\n]*recipes?[^"”\n]*\.md)["”]/i.exec(ask.rules), f = m && join(dirname(join(ask.dir, "x")), m[1]); return f && existsSync(f) ? parseRecipes(readFileSync(f, "utf8")) : []; };
