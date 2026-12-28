// Whole folders by what is in their files, without Finder: the same file twice under other names, and what differs between two folders.
// Names and dates prove nothing, so files of one length are compared by their contents. Nothing is ever deleted or written over: what has to
// give way is moved into a folder of its own, and the answer says which one.
import { createHash } from "node:crypto";
import { closeSync, copyFileSync, constants, existsSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, renameSync, rmdirSync, statSync, utimesSync } from "node:fs";
import { basename, dirname, extname, join, relative, sep } from "node:path";
import { freshPath } from "./mac.js";

const MOST = 50_000, TOLD = 25, PIECE = 1 << 20;
/** Folders that are one thing to a person: never looked into, never taken apart. */
const ONE_THING = /\.(?:app|pages|numbers|key|rtfd|bundle|framework|photoslibrary|musiclibrary|tvlibrary|xcodeproj|playground|pkg)$/i;

/** Every file under a folder, by its place inside it. Hidden files and links stay out; whole packages are named, not opened. */
export function filesUnder(root, { except } = {}) {
  const files = new Map(), packages = [], todo = [root];
  while (todo.length) {
    const dir = todo.pop();
    for (const n of readdirSync(dir)) {
      if (n.startsWith(".")) continue;
      const p = join(dir, n), s = lstatSync(p);
      if (s.isSymbolicLink() || p === except) continue;
      if (s.isDirectory()) { if (ONE_THING.test(n)) packages.push(relative(root, p)); else todo.push(p); continue; }
      if (!s.isFile()) continue;
      if (files.size >= MOST) throw new Error(`more than ${MOST} files are in there: take a smaller folder`);
      files.set(relative(root, p).normalize("NFC"), { path: p, size: s.size, at: s.mtimeMs });
    }
  }
  return { files, packages };
}

/** The mark of a file's contents, read in pieces, so that a long film needs no memory. */
export function markOf(file) {
  const fd = openSync(file, "r"), hash = createHash("sha256"), piece = Buffer.allocUnsafe(PIECE);
  try { for (let n; (n = readSync(fd, piece, 0, PIECE, null)) > 0;) hash.update(piece.subarray(0, n)); } finally { closeSync(fd); }
  return hash.digest("hex");
}
const by = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); m.set(k, [...(m.get(k) ?? []), x]); } return [...m.values()]; };
const listed = (all, most = TOLD) => `${all.slice(0, most).join("\n")}${all.length > most ? `\n… and ${all.length - most} more` : ""}`;
const count = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

const moved = new Map(); // folder -> what the last tidying of doubles moved, so that "keep the newest instead" starts from the same files
function putBack(root) {
  const last = moved.get(root) ?? [];
  for (const { from, to } of last) if (existsSync(to) && !existsSync(from)) { mkdirSync(dirname(from), { recursive: true }); renameSync(to, from); }
  moved.delete(root);
  return last.length;
}

/** The same contents more than once. With `to`, all but one of each go into that folder (made inside), and the kept one stays where it is. */
export function doubles(root, { to, keep = "oldest" } = {}) {
  if (!["oldest", "newest"].includes(keep)) throw new Error("keep is oldest or newest");
  if (to && (/[/\\]|^\./.test(to) || !to.trim())) throw new Error("to is only the name of the new folder");
  if (to) putBack(root);
  const aside = to ? join(root, to) : undefined, { files, packages } = filesUnder(root, { except: aside });
  const all = [...files].map(([name, f]) => ({ name, ...f })), older = (a, b) => a.at - b.at || a.name.length - b.name.length || (a.name < b.name ? -1 : 1);
  const groups = by(all.filter((f) => f.size > 0), (f) => f.size).filter((g) => g.length > 1).flatMap((g) => by(g, (f) => markOf(f.path))).filter((g) => g.length > 1)
    .map((g) => { const s = [...g].sort(older); return keep === "newest" ? s.reverse() : s; }).sort((a, b) => (a[0].name < b[0].name ? -1 : 1));
  const empty = all.filter((f) => !f.size).length, extra = groups.reduce((n, g) => n + g.length - 1, 0);
  const more = `${empty ? `\n${count(empty, "file")} without any content left alone.` : ""}${packages.length ? `\nNot looked into: ${packages.slice(0, 5).join(", ")}` : ""}`;
  if (!extra) return { text: `No file is there twice: ${count(all.length, "file")} compared by their contents.${more}`, groups };
  const lines = listed(groups.map((g) => `${g[0].name} = ${g.slice(1).map((f) => f.name).join(" = ")}`));
  if (!to) return { text: `${count(extra, "double")} among ${count(all.length, "file")}, compared by their contents (${keep} first, nothing moved):\n${lines}${more}`, groups };
  mkdirSync(aside, { recursive: true });
  const done = [];
  moved.set(root, done);
  for (const f of groups.flatMap((g) => g.slice(1))) {
    const name = basename(f.name), ext = extname(name), out = existsSync(join(aside, name)) ? freshPath(aside, basename(name, ext), ext) : join(aside, name);
    renameSync(f.path, out);
    done.push({ from: f.path, to: out });
  }
  const left = filesUnder(root, { except: aside }).files.size;
  if (left !== all.length - extra) throw new Error(`${left} files are left instead of ${all.length - extra}: look at the folder`);
  return { text: `${count(extra, "double")} moved into “${to}”, the ${keep} of each kept in its place; ${left} different files left, nothing deleted. Kept = moved:\n${lines}${more}`, groups };
}

const SAME_TIME = 2000; // some disks keep times only to two seconds
/** What differs between two folders. With `same`, the second becomes like the first; what gives way lies in a safety folder beside it. */
export function compare(a, b, { same = false, today = new Date() } = {}) {
  if (a === b || b.startsWith(a + sep) || a.startsWith(b + sep)) throw new Error("the two folders lie inside each other");
  const A = filesUnder(a), B = filesUnder(b), one = basename(a), two = basename(b);
  const onlyA = [...A.files.keys()].filter((n) => !B.files.has(n)).sort(), onlyB = [...B.files.keys()].filter((n) => !A.files.has(n)).sort();
  const both = [...A.files.keys()].filter((n) => B.files.has(n)).sort();
  const changed = both.filter((n) => A.files.get(n).size !== B.files.get(n).size || markOf(A.files.get(n).path) !== markOf(B.files.get(n).path));
  const newer = (n) => { const d = A.files.get(n).at - B.files.get(n).at; return Math.abs(d) < SAME_TIME ? "same date" : `newer in ${d > 0 ? one : two}`; };
  const part = (title, names, say = (n) => n) => (names.length ? `\n${title} (${names.length}):\n${listed(names.map(say), 40)}` : "");
  const packages = [...new Set([...A.packages, ...B.packages])], more = packages.length ? `\nNot compared: ${packages.slice(0, 5).join(", ")}` : "";
  const told = `${part(`Only in ${one}`, onlyA)}${part(`Only in ${two}`, onlyB)}${part("Changed", changed, (n) => `${n} (${newer(n)})`)}`;
  const facts = { onlyA, onlyB, changed, equal: both.length - changed.length };
  if (!told) return { text: `Both folders hold the same ${count(both.length, "file")}, compared by their contents.${more}`, ...facts };
  if (!same) return { text: `${count(facts.equal, "file is", "files are")} the same, compared by their contents.${told}${more}`, ...facts };
  const safe = onlyB.length + changed.length ? freshPath(dirname(b), `${two} before ${today.toLocaleDateString("sv")}`, "") : null;
  for (const n of [...onlyB, ...changed]) { const f = B.files.get(n).path, to = join(safe, n); mkdirSync(dirname(to), { recursive: true }); renameSync(f, to); }
  for (const n of [...onlyA, ...changed]) {
    const from = A.files.get(n), to = join(b, n);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from.path, to, constants.COPYFILE_EXCL);
    utimesSync(to, statSync(from.path).atime, new Date(from.at));
  }
  for (const n of onlyB) { let d = dirname(join(b, n)); while (d !== b && !existsSync(join(a, relative(b, d))) && !readdirSync(d).some((x) => x !== ".DS_Store")) { try { rmdirSync(d); } catch { break; } d = dirname(d); } }
  const now = compare(a, b);
  if (now.onlyA.length + now.onlyB.length + now.changed.length) throw new Error(`the folders still differ: ${now.text}`);
  return { text: `“${two}” holds the same ${count(now.equal, "file")} as “${one}” now, checked by their contents.${safe ? ` What gave way (${onlyB.length + changed.length}) lies in “${basename(safe)}” beside it; nothing was deleted.` : ""} It was:${told}${more}`, safe, ...facts };
}
