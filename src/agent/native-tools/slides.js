// A designed presentation from the words of its slides (src/slides/): made as a file in seconds, then brought into Google Slides or opened in PowerPoint
// or Keynote. The last talk is kept, so that "make the third slide shorter" changes that slide and nothing else.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { platform } from "../../platform/index.js";
import { LOOKS } from "../../slides/looks.js";
import { changed, drawAll, lookFor, sheet, toFile, withPhotos } from "../../slides/talk.js";
import { exec, openFileArgs, resolveHomePath } from "./sh.js";

export const SLIDES_HELP = `Makes a whole designed presentation with real photos in a few seconds, as a file: the look, places, sizes and photo credits are done for you. You write the content: one idea a slide, the title says the message ("Vesuvius buried a whole town", not "Vesuvius"), short sentences, different kinds one after the other, a photo on most slides, 6 to 12 slides unless they said how many.
Kinds: cover {photo}; grid {title, points: 2 to 6 of {head, text, photo}, so}; photo {title, photo, caption, points: 1 to 4 of {head, text, at}, so}; photos {title, photos: [{photo, caption}]}; facts {title, rows: [[name, value]], photo}; numbers {title, numbers: 1 to 4 of {n, text}, so}; points {title, points, so}; quote {text, by}; sources {lines}, last, with where the facts are from.
photo: the name of the English Wikipedia article that shows it ("Mount Etna"). so: what the slide means, in one sentence. at: [across, down] from 0 to 1, puts the point's number on the photo; only after you have seen it, with change. section, label: small words at the top.
The answer has a picture of all slides: look whether each photo shows the right thing and nothing is empty, and put it right with change: [{slide: 3, set: {…}}, {slide: 4, remove: true}, {after: 2, add: {…}}, {slide: 5, to: 2}]. for: google when they want Google Slides, else powerpoint or keynote.`;
export const SLIDES_PROPERTIES = {
  title: { type: "string" }, subtitle: { type: "string" }, by: { type: "string", description: "who gives the talk, or for whom" },
  look: { type: "string", enum: Object.keys(LOOKS), description: Object.entries(LOOKS).map(([k, l]) => `${k}: ${l.about}`).join("; ") },
  slides: { type: "array", items: { type: "object" } }, change: { type: "array", items: { type: "object" }, description: "changes to the talk made last" },
  for: { type: "string", enum: ["google", "powerpoint", "keynote"] }, folder: { type: "string", description: "Documents when left out" },
};
const APPS = { powerpoint: "com.microsoft.Powerpoint", keynote: "com.apple.Keynote" };
const album = new Map(); // photos of this session: words -> photo
const kept = () => join(platform.stateDir(), "talk.json");
const last = () => { try { return JSON.parse(readFileSync(kept(), "utf8")); } catch { return null; } };
const freeName = (dir, title) => { const base = String(title).replace(/[/:\\]/g, "-").replace(/^\.+/, "").trim().slice(0, 80) || "Presentation"; for (let i = 1; ; i++) { const f = join(dir, `${base}${i > 1 ? ` ${i}` : ""}.pptx`); if (!existsSync(f)) return f; } };

/** A picture of all slides, made by the Mac's own preview without a window. */
async function look(pages, style, run) {
  const dir = mkdtempSync(join(tmpdir(), "talk-"));
  try {
    writeFileSync(join(dir, "all.pptx"), sheet(pages, style));
    await run("/usr/bin/qlmanage", ["-t", "-s", "1800", "-o", dir, join(dir, "all.pptx")], { timeout: 15_000 });
    return readFileSync(join(dir, "all.pptx.png"));
  } catch { return null; } finally { rmSync(dir, { recursive: true, force: true }); }
}

export async function runSlides(args = {}, { run = exec, home = homedir(), signal, get } = {}) {
  const before = last(), changing = args.change && !args.slides;
  if (changing && !before) return { text: "error: there is no talk yet: give title and slides" };
  if (!changing && !(Array.isArray(args.slides) && args.slides.length)) return { text: "error: slides are needed: a list of slides, each with its kind" };
  const { title, subtitle, by, look: named, for: target } = { ...(changing && { ...before.deck, for: before.for }), ...Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined)) };
  if (!String(title ?? "").trim()) return { text: "error: title is required" };
  const deck = { title, subtitle, by, look: named }, to = Object.hasOwn(APPS, target) ? target : "google";
  let slides, pages, missing;
  const style = lookFor(named, { own: to !== "google" }), seen = lookFor(named, { own: true });
  try {
    slides = changing ? changed(before.slides, args.change) : args.slides;
    const got = await withPhotos(slides, album, { signal, ...(get && { get }) });
    missing = got.missing;
    pages = drawAll(style, deck, got.slides);
    writeFileSync(kept(), JSON.stringify({ deck, slides, for: to, file: before?.file }), { mode: 0o600 }); // also when it is put right in the next call
    const dir = resolveHomePath(args.folder || "~/Documents", { home, searchDesktop: true });
    mkdirSync(dir, { recursive: true });
    const file = changing && before.file && existsSync(before.file) && !args.folder ? before.file : freeName(dir, title);
    writeFileSync(file, toFile(deck, pages, style));
    writeFileSync(kept(), JSON.stringify({ deck, slides, for: to, file }), { mode: 0o600 });
    const image = await look(drawAll(seen, deck, got.slides), seen, run);
    if (to !== "google" && !process.env.OPENSKYDIVE_NO_OPEN) await run("/usr/bin/open", ["-g", ...await openFileArgs(file, { app: APPS[to] })]).catch(() => {});
    const next = to === "google" ? " It is not in Google Slides yet: when the picture is right, open https://slides.new and bring it in with File > Import slides > Upload." : "";
    return { text: `ok: ${pages.length} slides saved as ${file.replace(home, "~")}.${missing.length ? `\nWithout a photo: ${missing.join("; ")}` : ""}${next}`, image, file };
  } catch (e) {
    if (e.name === "AbortError") throw e;
    if (slides && !changing) writeFileSync(kept(), JSON.stringify({ deck, slides, for: to, file: before?.file }), { mode: 0o600 });
    return { text: `error: not saved yet. ${e.message}\nThe rest is kept: send only change for these slides.` };
  }
}
