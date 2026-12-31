// A few good photos of what is drawn most often, inside the app: for when the free photo sites answer nothing (too many questions, no internet).
// Each was looked at by hand; who took it and its licence stand in stock/photos.json and are told like those of any other photo.
import { readFileSync } from "node:fs";
import { mainThing } from "./words.js";

const HERE = new URL("./stock/", import.meta.url);
const EXTRA = /\b(?:old|young|wild|majestic|lone|fierce|happy|adult|beautiful|single)\b/g;
const one = (s) => s.replace(/ies$/, "y").replace(/ves$/, "f").replace(/([^s])s$/, "$1");
let known;
const photos = () => (known ??= JSON.parse(readFileSync(new URL("photos.json", HERE), "utf8")));

/** The photo of exactly this thing, or null: a sea lion is no lion. The place it should be in is left out. */
export function stockPhoto(subject, list = photos()) {
  const thing = one(mainThing(subject).replace(EXTRA, "").replace(/\s+/g, " ").trim());
  const p = list.find((x) => [x.name, ...(x.also ?? [])].some((n) => one(mainThing(n)) === thing));
  return p ? { title: p.title ?? p.name, by: p.by, licence: p.licence, from: `${p.from} (kept in Jarvis)`, url: p.page, file: p.file } : null;
}
export const stockBytes = (p) => readFileSync(new URL(p.file, HERE));
