// mac_files: single file jobs by plain words, without Finder: make, copy, duplicate, rename, bin and put back, unzip, tag, size, sort, join
// PDFs, read the text of a picture, cut out its subject. "it" is the file last worked on (subject.js), else the one selected in Finder.
// Home folder only. Nothing here replaces a file, and nothing is deleted: the bin is macOS's own, and "undo" takes the file out again.
import { sameName } from "../../rules/file-names.js";
import { pdfText } from "./pdf-text.js";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative, sep } from "node:path";
import { platform } from "../../platform/index.js";
import { setSubject, subject } from "../subject.js";
import { compare, doubles } from "./folders.js";
import { freshPath, helper, toClipboard } from "./mac.js";
import { asq, exec, jxa, osascript, resolveHomePath, openFileArgs } from "./sh.js";
import { mayNow } from "./may-script.js";
import { openBehind } from "../../hands.js";

const short = (p) => p.replace(homedir(), "~");
const ok = (text, more = {}) => ({ text: `ok: ${text}`, ...more });
const IT = /^(?:it|this|that|this file|that file|the file|this picture|this image|this photo|this png|the picture|the image)$/i;
const COPY = /^(?:the|that|this) (?:copy|duplicate)$/i;
const fail = (m) => { throw new Error(m); };

const selected = async (run) => (await osascript(`tell application id "com.apple.finder" to if (count of (selection as list)) is 1 then return POSIX path of (selection as alias)`, 5000, run).catch(() => "")).trim().replace(/\/$/, "");
const PICTURE = /^(?:this|that|the) (?:picture|image|photo|png|jpe?g)$/i, IMAGE = /\.(?:png|jpe?g|heic|tiff?|gif|webp|bmp)$/i;
/** "This picture": the last file when it is one, else the one selected in the Finder, else the newest one in the folder at hand. */
async function shownPicture(run) {
  const last = subject("file"), dir = subject("folder");
  if (last && IMAGE.test(last) && existsSync(last)) return last;
  const mine = await selected(run);
  if (IMAGE.test(mine)) return mine;
  const all = dir && existsSync(dir) ? readdirSync(dir).filter((n) => IMAGE.test(n)).map((n) => join(dir, n)) : [];
  return all.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0] ?? null;
}
/** How much of a text is the word looked for: the note that says it comes before the long list that mentions it. */
const share = (f, q) => { const t = readFileSync(f, "utf8").toLowerCase(); return ((t.split(q).length - 1) * q.length) / Math.max(1, t.length); };
/** The one file or folder the words mean. */
async function find(words, run) {
  const w = String(words ?? "it").trim();
  if (COPY.test(w)) return subject("copy") ?? fail("no copy was made yet");
  if (PICTURE.test(w)) { const p = await shownPicture(run); if (p) return p; }
  if (IT.test(w)) { const f = subject("it"); return (f && existsSync(f) ? f : null) ?? (await selected(run) || fail("which file is not clear: name it")); }
  if (/^(?:the|that|this) folder$/i.test(w)) { const f = subject("folder"); return f && existsSync(f) ? f : fail("which folder is not clear: name it"); }
  const direct = resolveHomePath(w, { searchDesktop: true });
  if (existsSync(direct)) return direct;
  const base = subject("folder"), near = [base, join(homedir(), "Documents"), join(homedir(), "Desktop"), join(homedir(), "Downloads")].filter((d) => d && existsSync(d));
  for (const d of near) { const hit = readdirSync(d).filter((n) => sameName(n, w) || sameName(basename(n, extname(n)), w)); if (hit.length === 1) return join(d, hit[0]); }
  const q = w.replace(/["\\*]/g, "");
  const found = (await run("/usr/bin/mdfind", ["-onlyin", homedir(), `kMDItemFSName == "${q}*"cd`], { timeout: 8000 })).split("\n").filter((f) => f && !f.includes("/Library/") && !f.includes("/node_modules/"));
  if (found.length === 1) return found[0];
  return fail(found.length ? `${found.length} files are called ${w}: say which folder` : `no file called ${w}`);
}
const PLACES = { desktop: "Desktop", documents: "Documents", downloads: "Downloads" };
function folder(words) {
  const w = String(words).replace(/^(?:the|my)\s+/i, "").replace(/\s+folder$/i, "").trim(), known = PLACES[w.toLowerCase()];
  if (known) return join(homedir(), known);
  const last = subject("folder");
  if (last && sameName(basename(last), w)) return last;
  const d = resolveHomePath(w, { searchDesktop: true });
  return existsSync(d) && statSync(d).isDirectory() ? d : fail(`no folder called ${w}`);
}
const free = (dir, name) => { const p = join(dir, name); return existsSync(p) ? freshPath(dir, `${basename(name, extname(name))} copy`, extname(name)) : p; };
const named = (n) => (/[/\\]|^\./.test(n) ? fail("that is not a name a file can have") : n);

const makeFolder = ({ name, in: at }) => {
  const dir = join(at ? folder(at) : join(homedir(), "Documents"), named(name)), there = existsSync(dir);
  mkdirSync(dir, { recursive: true });
  setSubject({ folder: dir, it: dir });
  return ok(`The folder ${short(dir)} ${there ? "was already there" : "is made"}.`);
};
const makeFile = ({ name, in: at, text = "" }) => {
  const dir = at ? (/^(?:it|there|that folder)$/i.test(at) ? subject("folder") ?? fail("which folder is not clear") : folder(at)) : subject("folder") ?? join(homedir(), "Documents");
  const file = join(dir, extname(name) ? named(name) : `${named(name)}.txt`);
  if (existsSync(file)) fail(`${short(file)} is already there`);
  writeFileSync(file, text ? `${text}\n` : "", { flag: "wx" });
  setSubject({ file, folder: dir });
  return ok(`Made ${short(file)}.`);
};
/** What the Mac or a person's whole work lives in is never renamed, moved or binned. "Rename it" took the folder a Finder window showed for "it", and that
 * was Downloads; only the system's own lock kept it (31 Dec 2026). */
export function mayGo(path, home = homedir()) {
  const inside = relative(home, path), parts = inside.split(sep), cloud = join("Library", "Mobile Documents", "com~apple~CloudDocs");
  if (inside === "") return false;
  if (inside.startsWith("..")) return /^\/(?:Volumes\/[^/]+|private\/tmp|tmp|private\/var\/folders|var\/folders)\/./.test(path);
  if (parts.length === 1) return !/^(?:Desktop|Documents|Downloads|Library|Movies|Music|Pictures|Public|Applications|Sites|\..*)$/i.test(parts[0]);
  return parts[0] !== "Library" || (inside.startsWith(cloud + sep) && !/^(?:Desktop|Documents|Downloads)$/i.test(inside.slice(cloud.length + 1)));
}
const goes = async (words, run) => { const f = await find(words, run); return mayGo(f) ? f : fail(`${short(f)} is a folder the Mac or all your work needs, so it stays as it is; say which file or folder is meant`); };
const rename = async ({ path, name }, { run }) => {
  const from = await goes(path, run), to = join(dirname(from), extname(name) || statSync(from).isDirectory() ? named(name) : `${named(name)}${extname(from)}`);
  if (existsSync(to)) fail(`${basename(to)} is already there`);
  renameSync(from, to);
  setSubject(statSync(to).isDirectory() ? { folder: to, it: to } : { file: to });
  return ok(`It is called ${basename(to)} now.`);
};
const copy = async ({ path, to }, { run }) => {
  const from = await find(path, run), dir = to ? folder(to) : dirname(from);
  const out = to ? free(dir, basename(from)) : freshPath(dir, `${basename(from, extname(from))} copy`, extname(from));
  cpSync(from, out, { recursive: true, errorOnExist: true, force: false });
  setSubject({ file: from, copy: out, home: dirname(from) });
  return ok(`Made ${short(out)}.`);
};
const move = async ({ path, to }, { run }) => {
  const from = await goes(path, run), dir = to === "back" ? subject("home") ?? fail("where it came from is not known") : folder(to), out = free(dir, basename(from));
  renameSync(from, out);
  setSubject({ ...(COPY.test(path) ? { copy: out } : { file: out }), home: dirname(from) });
  return ok(`Moved to ${short(out)}.`);
};
const bin = async ({ path }, { run, rt }) => {
  const from = await goes(path, run);
  // A document that belongs to an app (Pages) is not Jarvis's to move; the Finder may (1 Jan 2027: 15 s by hand).
  const there = (await helper(rt)("trash", { path: from }).catch(async (e) => {
    if (!/permission/i.test(e.message) || !(await mayNow("com.apple.finder"))) throw e;
    return { path: String(await osascript(`tell application id "com.apple.finder" to return POSIX path of ((delete (POSIX file ${asq(from)} as alias)) as alias)`, 15000, run)).trim() };
  })).path;
  if (existsSync(from)) fail("it is still there");
  setSubject({ binned: { from, there } });
  return ok(`${basename(from)} is in the bin.`);
};
const putBack = async () => {
  const b = subject("binned") ?? fail("nothing was put in the bin just now");
  if (existsSync(b.from)) fail(`${basename(b.from)} is there again already`);
  renameSync(b.there, b.from);
  setSubject({ binned: null });
  return ok(`${basename(b.from)} is back.`);
};
const zip = async ({ path }, { run }) => {
  const from = await find(path, run), out = freshPath(dirname(from), basename(from, statSync(from).isDirectory() ? "" : extname(from)), ".zip");
  await run("/usr/bin/bsdtar", ["--no-mac-metadata", "--exclude", ".DS_Store", "-a", "-cf", out, "-C", dirname(from), `./${basename(from)}`], { timeout: 120_000 });
  setSubject({ zip: out });
  return ok(`Made ${short(out)}.`);
};
const unzip = async ({ path }, { run }) => {
  const from = IT.test(path) ? subject("zip") ?? await find(path, run) : await find(path, run);
  const stem = basename(from, extname(from)), dir = freshPath(dirname(from), stem, "");
  await run("/usr/bin/ditto", ["-x", "-k", from, dir], { timeout: 120_000 });
  const inside = readdirSync(dir).filter((n) => n !== "__MACOSX"); // one folder in the zip with the zip's own name: not twice inside each other
  if (inside.length === 1 && inside[0] === stem && statSync(join(dir, stem)).isDirectory()) { const deep = join(dir, stem); for (const n of readdirSync(deep)) renameSync(join(deep, n), join(dir, `${n}`)); rmdirSync(deep); }
  return ok(`Unzipped to ${short(dir)}.`);
};
const TAGS = { red: 6, orange: 7, yellow: 5, green: 2, blue: 4, purple: 3, grey: 1, gray: 1 };
const tag = async ({ path, colour }, { run }) => {
  const f = await find(path, run), c = String(colour).toLowerCase();
  if (!TAGS[c]) fail(`${colour} is not a tag colour`);
  const label = c.replace("gray", "grey").replace(/^./, (x) => x.toUpperCase());
  const set = (await jxa(`ObjC.import("Foundation"); const u = $.NSURL.fileURLWithPath(${JSON.stringify(f)}); u.setResourceValueForKeyError($([${JSON.stringify(label === "Grey" ? "Gray" : label)}]), $.NSURLTagNamesKey, null);
    const v = Ref(); $.NSURL.fileURLWithPath(${JSON.stringify(f)}).getResourceValueForKeyError(v, $.NSURLTagNamesKey, null); ObjC.deepUnwrap(v[0]).join(",")`, 5000, run)).toLowerCase();
  return set.includes(c.replace("grey", "gray")) ? ok(`${basename(f)} has the ${label.toLowerCase()} tag.`) : fail("the tag was not set");
};
const total = (p) => { const s = statSync(p); return s.isDirectory() ? readdirSync(p).reduce((n, x) => n + total(join(p, x)), 0) : s.size; };
const size = async ({ path }, { run }) => {
  const f = await find(path, run), n = total(f);
  return ok(`${basename(f)} is ${n < 1000 ? `${n} bytes` : n < 1e6 ? `${Math.round(n / 1e3)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e9).toFixed(2)} GB`}${statSync(f).isDirectory() ? `, with ${readdirSync(f).filter((x) => !x.startsWith(".")).length} items` : ""}.`);
};
const open = async ({ path, app, latest }, { run }) => {
  const dir = join(homedir(), "Downloads");
  const f = latest ? readdirSync(dir).filter((n) => !n.startsWith(".") && !/\.(?:crdownload|download|part)$/.test(n)).map((n) => join(dir, n)).sort((a, b) => statSync(b).birthtimeMs - statSync(a).birthtimeMs)[0] ?? fail("Downloads is empty") : await find(path, run);
  if (latest && /\.(?:app|pkg|dmg|command|sh|mpkg|workflow|scpt)$/i.test(f)) return ok(`Your last download is ${basename(f)}. It is an installer or a program, so it was not started.`);
  await run("/usr/bin/open", openBehind(await openFileArgs(f, { app })));
  setSubject({ file: f });
  return ok(`${basename(f)} is open${app ? ` in ${app}` : ""}.`);
};
const preview = async ({ path }, { run, rt }) => {
  const f = await find(path, run);
  await run("/usr/bin/open", openBehind(["-R", f])); // shown and selected in the Finder
  await new Promise((k) => setTimeout(k, 350));
  await helper(rt)("key", { app: "com.apple.finder", key: "cmd+y" });
  return ok(`A preview of ${basename(f)} shows.`);
};
const copyPath = async ({ path }, { run }) => { const f = await find(path, run); await toClipboard(f); return (await run("/usr/bin/pbpaste", [])) === f ? ok(`The path is on the clipboard: ${f}`) : fail("the clipboard did not take it"); };

const picture = async ({ path, format, width }, { run }) => {
  const f = await find(path, run), ext = format ? `.${format.toLowerCase().replace("jpeg", "jpg")}` : extname(f), out = freshPath(dirname(f), `${basename(f, extname(f))}${width ? ` ${width}` : ""}`, ext);
  await run("/usr/bin/sips", [...(width ? ["--resampleWidth", String(width)] : []), "-s", "format", { ".jpg": "jpeg", ".tif": "tiff" }[ext] ?? ext.slice(1), f, "--out", out]);
  if (!existsSync(out)) fail("the picture could not be made");
  if (width && !(await run("/usr/bin/sips", ["-g", "pixelWidth", out])).includes(String(width))) fail("the new picture has another width");
  setSubject({ picture: out });
  return ok(`Made ${short(out)}${width ? `, ${width} pixels wide as read back from the file` : ""}.`);
};
const joinPdfs = async ({ paths = [] }, { run }) => {
  const dir = subject("folder") ?? join(homedir(), "Documents");
  const files = paths.length ? await Promise.all(paths.map((p) => find(p, run))) : readdirSync(dir).filter((n) => /\.pdf$/i.test(n) && !/^Joined/i.test(n)).map((n) => join(dir, n));
  if (files.length < 2 || (!paths.length && files.length > 2)) fail(`which PDFs to join is not clear: ${files.length} are in ${short(dir)}`);
  const out = freshPath(dirname(files[0]), "Joined", ".pdf");
  const [want, got] = JSON.parse(await jxa(`ObjC.import("PDFKit"); const doc = $.PDFDocument.alloc.init, url = (p) => $.NSURL.fileURLWithPath(p); let n = 0;
    for (const p of ${JSON.stringify(files)}) { const d = $.PDFDocument.alloc.initWithURL(url(p)); for (let i = 0; i < Number(d.pageCount); i++) doc.insertPageAtIndex(d.pageAtIndex(i), n++); }
    doc.writeToURL(url(${JSON.stringify(out)})); JSON.stringify([n, Number($.PDFDocument.alloc.initWithURL(url(${JSON.stringify(out)})).pageCount)])`, 30_000, run));
  return want && want === got ? ok(`Made ${short(out)} with all ${got} pages.`) : fail("the joined PDF lacks pages");
};
const VISION = (f) => `ObjC.import("Vision"); ObjC.import("AppKit"); const h = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(${JSON.stringify(f)}), $.NSDictionary.dictionary);`;
const textOf = async ({ path }, { run }) => {
  const f = await find(path, run);
  const text = /\.pdf$/i.test(f) ? (await pdfText(f, { run })).text : await jxa(`${VISION(f)} const r = $.VNRecognizeTextRequest.alloc.init; r.recognitionLevel = 0; r.recognitionLanguages = $(["en-US", "fr-FR", "es-ES"]); h.performRequestsError($([r]), null);
    ObjC.unwrap(r.results).map((o) => ObjC.unwrap(o.topCandidates(1).objectAtIndex(0).string)).join("\\n")`, 30_000, run);
  if (!text) return { text: `error: there is no text in ${basename(f)}` };
  await toClipboard(text);
  return ok(`The text is on the clipboard: ${text.slice(0, 400)}`);
};
const cutOut = async ({ path }, { run }) => {
  const f = await find(path, run), out = freshPath(dirname(f), `${basename(f, extname(f))} cut out`, ".png");
  const n = await jxa(`${VISION(f)} ObjC.import("CoreImage"); const r = $.VNGenerateForegroundInstanceMaskRequest.alloc.init; h.performRequestsError($([r]), null);
    const o = r.results.count > 0 ? r.results.objectAtIndex(0) : null; let n = 0;
    if (o) { n = Number(o.allInstances.count); const b = o.generateMaskedImageOfInstancesFromRequestHandlerCroppedToInstancesExtentError(o.allInstances, h, false, null);
      const rep = $.NSBitmapImageRep.alloc.initWithCIImage($.CIImage.imageWithCVPixelBuffer(b)); rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $.NSDictionary.dictionary).writeToFileAtomically(${JSON.stringify(out)}, true); } String(n)`, 40_000, run);
  return Number(n) && existsSync(out) ? ok(`Made ${short(out)}.`) : { text: `error: no clear subject was found in ${basename(f)}` };
};
const KIND = [["Pictures", /\.(?:png|jpe?g|heic|gif|tiff?|webp|svg)$/i], ["PDFs", /\.pdf$/i], ["Videos", /\.(?:mov|mp4|m4v)$/i], ["Sound", /\.(?:mp3|m4a|wav|aiff?)$/i], ["Archives", /\.(?:zip|dmg|tar|gz)$/i], ["Tables", /\.(?:csv|xlsx?|numbers)$/i], ["Documents", /\.(?:txt|md|rtf|docx?|pages|key|pptx?)$/i]];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const PLACE = { kind: (n) => KIND.find(([, re]) => re.test(n))?.[0] ?? "Other", year: (_, s) => String(s.mtime.getFullYear()), month: (_, s) => `${String(s.mtime.getMonth() + 1).padStart(2, "0")} ${MONTH[s.mtime.getMonth()]}`, ending: (n) => extname(n).slice(1).toUpperCase() || "Other" };
const SORTED = new Set(); // folders that a sorting has made
/** Loose files into folders by kind, and below them by year and month when asked. again: also the files in folders that an earlier sorting made. */
const sortFolder = ({ path, by = ["kind"], again }) => {
  const dir = path ? folder(path) : subject("folder") ?? fail("which folder is not clear"), steps = [by].flat(), wrong = steps.find((b) => !Object.hasOwn(PLACE, b)), done = {}, left = new Set();
  if (wrong || !steps.length) return fail(`by takes ${Object.keys(PLACE).join(", ")}`);
  const made = (f) => SORTED.has(f); // never into a folder of the user's own, also when it is called 2024
  const loose = (at) => readdirSync(at).filter((n) => !n.startsWith(".")).flatMap((n) => { const f = join(at, n); if (!statSync(f).isDirectory()) return [f]; if (!again || !made(f)) return []; left.add(f); return loose(f); });
  let moved = 0;
  for (const f of loose(dir)) {
    const s = statSync(f), into = steps.map((b) => PLACE[b](basename(f), s)), to = join(dir, ...into); done[into.join("/")] = (done[into.join("/")] ?? 0) + 1;
    if (dirname(f) === to) continue;
    for (let k = 1; k <= into.length; k++) { const d = join(dir, ...into.slice(0, k)); if (!existsSync(d)) { mkdirSync(d); SORTED.add(d); } }
    renameSync(f, free(to, basename(f))); moved++;
  }
  // Folders of the sorting before that are empty now go, the innermost first.
  for (const d of [...left].sort((x, y) => y.length - x.length)) { const rest = readdirSync(d); if (rest.some((n) => n !== ".DS_Store")) continue; for (const n of rest) unlinkSync(join(d, n)); rmdirSync(d); SORTED.delete(d); }
  const list = Object.entries(done).sort(([x], [y]) => x.localeCompare(y));
  return list.length ? ok(`Sorted ${list.reduce((n, [, k]) => n + k, 0)} files (${moved} moved) into ${list.map(([k, n]) => `${k} (${n})`).join(", ").slice(0, 3000)}.${steps.some((b) => b === "year" || b === "month") ? " Year and month are those of the last change of each file." : ""}`) : ok("There were no loose files to sort.");
};
const search = async ({ query, inside }, { run }) => {
  const q = String(query).replace(/["\\*]/g, "").trim(), here = subject("folder");
  const near = here && inside ? readdirSync(here).filter((n) => /\.(?:txt|md|csv)$/i.test(n) && readFileSync(join(here, n), "utf8").toLowerCase().includes(q.toLowerCase())).map((n) => join(here, n)).sort((a, b) => share(b, q.toLowerCase()) - share(a, q.toLowerCase())) : [];
  const hits = near.length ? near : (await run("/usr/bin/mdfind", ["-onlyin", homedir(), inside ? `kMDItemTextContent == "${q}"cd` : `kMDItemFSName == "*${q}*"cd`], { timeout: 8000 })).split("\n").filter((f) => f && !f.includes("/Library/") && !f.includes("/node_modules/"));
  if (!hits.length) return { text: `error: nothing found for ${q}` };
  setSubject({ file: hits[0] });
  return ok(hits.length === 1 ? `Found ${short(hits[0])}.` : `Found ${hits.length}. First: ${hits.slice(0, 5).map(short).join(", ")}.`);
};

/** A folder by its path or by the name it goes by, wherever it lies in the home folder. */
const anyFolder = async (words, run) => {
  let dir;
  try { dir = folder(words); } catch { dir = await find(String(words).replace(/^(?:the|my)\s+/i, "").replace(/\s+folder$/i, ""), run); }
  return statSync(dir).isDirectory() ? dir : fail(`${basename(dir)} is a file, not a folder`);
};
const doublesIn = async ({ path, to, keep }, { run }) => { const dir = path ? await anyFolder(path, run) : subject("folder") ?? fail("which folder is not clear"); setSubject({ folder: dir }); return ok(`${short(dir)}: ${doubles(dir, { to, keep }).text}`); };
const compareTwo = async ({ path, with: other, same }, { run }) => { const a = await anyFolder(path, run), b = await anyFolder(other ?? fail("compare needs with: the second folder"), run); return ok(compare(a, b, { same: same === true }).text); };

const DO = { make_folder: makeFolder, make_file: makeFile, rename, copy, move, bin, put_back: putBack, zip, unzip, tag, size, open, preview, copy_path: copyPath, picture, join_pdfs: joinPdfs, text_of: textOf, cut_out: cutOut, sort: sortFolder, doubles: doublesIn, compare: compareTwo, search };
export const FILE_DOES = Object.keys(DO);
export const MAC_FILES_HELP = `args: {do, path, ...}; path is a full path, a name, or "it" (the last file). make_folder {name, in?}; make_file {name, in?, text?}; rename {path, name}; copy {path, to?: folder}; move {path, to: folder};
bin {path}; put_back; zip {path}; unzip {path}; tag {path, colour}; size {path}; open {path, app?} or {latest: true}; preview {path}; copy_path {path}; picture {path, format?, width?}; join_pdfs {paths}; text_of {path}; cut_out {path}; sort {path: folder, by?: ["kind", "year", "month"] (folders in folders, in this order; also "ending"), again?: true (sorted before, now finer or otherwise)} (all in one call); doubles {path: folder, to?: name of a new folder in it for all but one of each, keep?: oldest|newest} (the same contents under any name, in one call; called again with another keep it starts from the first state); compare {path: folder, with: folder, same?: true makes the second like the first, with a safety copy} (new, missing, changed, by contents); search {query, inside?}.`;
export async function runMacFiles(args = {}, { run = exec, rt, os = platform.name } = {}) {
  if (os !== "darwin") return { text: "error: mac_files is for macOS" };
  const f = Object.hasOwn(DO, args.do) ? DO[args.do] : null;
  if (!f) return { text: `error: mac_files does ${FILE_DOES.join(", ")}` };
  try { return await f(args, { run, rt }); } catch (e) { return { text: `error: ${e.message}` }; }
}
