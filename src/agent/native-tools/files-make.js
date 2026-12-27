// New files out of old ones, in one call and without an app: a zip of files or a folder, and a picture turned, resized or saved in another
// format. Inside the home folder only; what is there already is never replaced, and the original is never changed, but for a picture that is
// itself to be turned ("turn each one the right way up"): nothing of it is lost, turning it back gives the same picture.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { resolveHomePath } from "./sh.js";

const short = (p, home) => p.replace(home, "~");
const wild = (p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");
/** `to` as a full path: a name goes beside the original, and so does "Small/one.jpg", unless it begins at the home folder or names one of its places. */
const FROM_HOME = /^(?:[/\\~]|(?:Desktop|Documents|Downloads|Pictures|Movies|Music)(?:[/\\]|$))/i;
const place = (to, beside, home) => resolveHomePath(FROM_HOME.test(to) ? to : join(beside, to), { home });

/** {path: folder or file, names?: some files of the folder, to?: the zip}. */
export async function zip({ path, names, to }, { run, home }) {
  if (!path) return { text: "error: zip needs path: a folder, a file, or the folder the names are in" };
  const src = resolveHomePath(path, { home, searchDesktop: true });
  if (!existsSync(src)) return { text: `error: not found: ${path}` };
  const list = Array.isArray(names) && names.length ? names : null;
  const from = list ? src : dirname(src), what = list ? readdirSync(src).filter((n) => !n.startsWith(".") && list.some((p) => wild(basename(String(p))).test(n))) : [basename(src)];
  if (!what.length) return { text: `error: nothing in ${short(src, home)} matches ${list.join(", ")}` };
  const name = to ? (/\.zip$/i.test(to) ? to : `${to}.zip`) : `${statSync(src).isDirectory() ? basename(src) : basename(src, extname(src))}.zip`;
  const out = place(name, list ? src : from, home);
  if (existsSync(out)) return { text: `error: ${short(out, home)} is already there: use another name` };
  await run("/usr/bin/bsdtar", ["--no-mac-metadata", "--exclude", ".DS_Store", "-a", "-cf", out, "-C", from, ...what.map((n) => `./${n}`)], { timeout: 120_000 });
  return { text: `ok: made ${short(out, home)} with ${what.join(", ")}` };
}

const TURN = { right: 90, left: 270, around: 180 }, FORMAT = { jpg: "jpeg", jpeg: "jpeg", png: "png", heic: "heic", tiff: "tiff", tif: "tiff", gif: "gif", bmp: "bmp", pdf: "pdf" };
/** The picture file itself turned, and named anew when `to` is given. The turned one is made beside it first and only then takes its place. */
async function turnItself({ src, angle, to }, { run, home }) {
  const ext = extname(src), out = to ? place(extname(to) ? to : `${to}${ext}`, dirname(src), home) : src;
  if (!angle) return { text: "error: say how to turn it: right, left or around" };
  if (extname(out).toLowerCase() !== ext.toLowerCase()) return { text: "error: the picture itself keeps its format; leave itself out for a copy in another one" };
  if (out !== src && existsSync(out)) return { text: `error: ${short(out, home)} is already there: use another name` };
  const next = join(dirname(src), `.${basename(src, ext)}-turning${ext}`);
  try {
    await run("/usr/bin/sips", ["-r", String(angle), src, "--out", next], { timeout: 60_000 });
    if (!existsSync(next) || !statSync(next).size) return { text: "error: the picture could not be turned; it is as it was" };
    renameSync(next, src);
  } finally { rmSync(next, { force: true }); }
  if (out !== src) renameSync(src, out);
  return { text: `ok: ${short(src, home)} itself is turned ${angle} degrees to the right${out === src ? "" : ` and is now called ${basename(out)}`}` };
}

/** All pictures of a folder, or those in `names`: `to` is "Small/*.jpg", or a folder. Everything is said of each one that failed. */
async function pictures({ path, names, turn, width, to, itself }, src, ctx) {
  const list = readdirSync(src).filter((n) => !n.startsWith(".") && FORMAT[extname(n).slice(1).toLowerCase()] && extname(n).toLowerCase() !== ".pdf" && (!names?.length || names.some((p) => wild(basename(String(p))).test(n))));
  if (!list.length) return { text: `error: no such pictures in ${path}` };
  const as = to ? (/\*/.test(to) ? to : `${to.replace(/[/\\]+$/, "")}/*`) : null, said = [];
  for (const n of list) said.push((await picture({ path: join(src, n), turn, width, itself, ...(as && !itself && { to: as.replace("*", basename(n, extname(n))) }) }, ctx)).text);
  const bad = said.filter((t) => t.startsWith("error"));
  return { text: `${bad.length === said.length ? "error" : "ok"}: ${said.length - bad.length} of ${said.length} pictures made\n${said.map((t) => t.replace(/^ok: |; the original is as it was$/g, "")).join("\n")}` };
}

/** {path, turn?: right | left | around, itself?, width?, to?: "turned.jpg"}; the ending of `to` says the format. */
export async function picture({ path, names, turn, width, to, itself }, { run, home }) {
  const src = path ? resolveHomePath(path, { home, searchDesktop: true }) : "";
  if (src && existsSync(src) && statSync(src).isDirectory()) return pictures({ path, names, turn, width, to, itself }, src, { run, home });
  if (!src || !existsSync(src) || statSync(src).isDirectory()) return { text: `error: picture not found: ${path ?? "path is required"}` };
  const angle = TURN[turn] ?? Number(turn ?? 0);
  if (!Number.isFinite(angle)) return { text: "error: turn is right, left or around" };
  if (itself === true) return turnItself({ src, angle, to }, { run, home });
  const ext = extname(src), name = to ? (extname(to) ? to : `${to}${ext}`) : `${basename(src, ext)}-${angle ? "turned" : width ? `${width}` : "copy"}${ext}`;
  const format = FORMAT[extname(name).slice(1).toLowerCase()];
  if (!format) return { text: `error: ${extname(name)} is not a picture format this makes (${Object.keys(FORMAT).join(", ")})` };
  const out = place(name, dirname(src), home);
  if (existsSync(out)) return { text: `error: ${short(out, home)} is already there: use another name` };
  mkdirSync(dirname(out), { recursive: true });
  await run("/usr/bin/sips", [...(angle ? ["-r", String(angle)] : []), ...(width > 0 ? ["--resampleWidth", String(Math.round(width))] : []), "-s", "format", format, src, "--out", out], { timeout: 60_000 });
  if (!existsSync(out)) return { text: "error: the picture could not be made" };
  return { text: `ok: made ${short(out, home)}${angle ? `, turned ${angle} degrees to the right` : ""}; the original is as it was` };
}
