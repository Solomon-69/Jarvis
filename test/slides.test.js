// Presentations (src/slides/): whatever the content, nothing leaves the page, nothing lies on something else, and everything can be read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LOOKS, contrast, lookFor, onTop } from "../src/slides/looks.js";
import { drawSlide } from "../src/slides/kinds.js";
import { changed, drawAll, sheet, toFile, withPhotos } from "../src/slides/talk.js";
import { photosFor, usable } from "../src/slides/photos.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const photo = (width, height, name = `p${width}`) => ({ name, data: PNG, type: "png", width, height, credit: "Ada Example, CC BY-SA 4.0", alt: "a photo" });
const long = "This sentence is about as long as the sentences that people really put on a slide.", deck = { title: "Bees and the people who keep them", subtitle: "A year in the garden", by: "For the village" };
const points = (n, more = {}) => Array.from({ length: n }, (_, i) => ({ head: `Point ${i + 1}`, text: long, ...more }));
const SLIDES = [
  { kind: "cover" }, { kind: "cover", photo: photo(1280, 720) }, { kind: "cover", photo: photo(800, 1200) },
  ...[2, 3, 4, 5, 6].map((n) => ({ kind: "grid", title: "What belongs together", points: points(n), ...(n < 4 && { so: long }) })),
  { kind: "grid", title: "With photos", points: [1280, 900, 700].map((w) => ({ head: "Name", text: long, photo: photo(w, 800) })) },
  ...[[1280, 853], [800, 1200], [1000, 1000], [1280, 500], [600, 1600]].map(([w, h]) => ({ kind: "photo", title: "One photo and what to see in it", caption: "Where and when it was taken", photo: photo(w, h), points: points(3, { at: [0.5, 0.5] }), so: long, label: "Spring" })),
  { kind: "facts", title: "In numbers", rows: Array.from({ length: 6 }, (_, i) => [`Name ${i}`, long]), photo: photo(1280, 500) }, { kind: "facts", title: "In numbers", rows: [["Height", "3,400 m"]] },
  ...[2, 3, 4, 6].map((n) => ({ kind: "photos", title: "Side by side", photos: Array.from({ length: n }, (_, i) => ({ photo: photo(700 + i * 200, 800), caption: "What it shows" })) })),
  ...[1, 2, 4].map((n) => ({ kind: "numbers", title: "How many?", numbers: Array.from({ length: n }, () => ({ n: "1,200 °C", text: "is how hot it can be inside" })), so: long })),
  { kind: "points", title: "To remember", points: [long, long, long, long], so: long }, { kind: "quote", text: long, by: "Somebody" }, { kind: "sources", lines: Array.from({ length: 12 }, () => long) },
];
const over = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

test("every kind of slide in every look: inside the page, nothing on top of something else, no photo squeezed", () => {
  for (const name of Object.keys(LOOKS)) for (const own of [true, false]) SLIDES.forEach((s, i) => {
    const page = drawSlide(lookFor(name, { own }), deck, s, i + 1), where = `${name} ${s.kind} ${i}`, words = page.items.filter((t) => t.text && t.what !== "number");
    for (const t of page.items) assert.ok(t.x >= -0.5 && t.y >= -0.5 && t.x + t.w <= 960.5 && t.y + t.h <= 540.5, `${where}: ${JSON.stringify(t).slice(0, 140)} leaves the page`);
    words.forEach((a, k) => { for (const b of words.slice(k + 1)) assert.ok(!over(a, b), `${where}: “${a.text.slice(0, 30)}” lies on “${b.text.slice(0, 30)}”`); });
    for (const p of page.items.filter((t) => t.what === "photo")) for (const t of words) assert.ok(!over(p, t), `${where}: “${t.text.slice(0, 30)}” lies on the photo`);
    for (const t of words) assert.ok(t.size >= 8.5, `${where}: “${t.text.slice(0, 30)}” is too small`);
  });
});

test("every look can be read", () => {
  for (const [name, l] of Object.entries(LOOKS)) {
    for (const under of [l.paper, l.block]) assert.ok(contrast(l.ink, under) >= 7, `${name}: words on ${under}`);
    assert.ok(contrast(l.soft, l.paper) >= 4.5, `${name}: small words`);
    assert.ok(contrast(l.accent, l.paper) >= 4.5, `${name}: large numbers`);
    assert.ok(contrast(onTop(l.accent), l.accent) >= 4.5, `${name}: the number in its circle`);
  }
});

test("words that are too long are said for all slides at once, with how long they may be", () => {
  const much = long.repeat(20);
  assert.throws(() => drawAll(lookFor("work"), deck, [{ kind: "cover" }, { kind: "points", title: "A", points: [much, much] }, { kind: "numbers", title: "B", numbers: [{ n: "1", text: much }] }]), (e) => /slide 2: /.test(e.message) && /slide 3: .*characters/.test(e.message));
  assert.throws(() => drawAll(lookFor("work"), deck, [{ kind: "chart", title: "A" }]), /slide 1: there is no kind chart/);
});

test("a change touches only the slides it names, by the numbers the user sees", () => {
  const all = ["a", "b", "c", "d"].map((title) => ({ title })), names = (c) => changed(all, c).map((s) => s.title).join("");
  assert.equal(names([{ slide: 2, set: { title: "B" } }]), "aBcd");
  assert.equal(names([{ slide: 2, remove: true }, { slide: 3, set: { title: "C" } }]), "aCd");
  assert.equal(names([{ after: 1, add: { title: "x" } }, { slide: 4, remove: true }]), "axbc");
  assert.equal(names([{ slide: 4, to: 2 }]), "adbc");
  assert.equal(names([{ slide: 1, to: 3 }]), "bcad");
  assert.throws(() => names([{ slide: 9, remove: true }]), /no slide 9/);
  assert.equal(all.length, 4);
});

const file = (title, more = {}) => ({ title: `File:${title}`, imageinfo: [{ mime: "image/jpeg", width: 3000, height: 2000, thumburl: `https://up.example/${title}`, extmetadata: { Artist: { value: "<a href='x'>Ada &amp; Bo</a>" }, LicenseShortName: { value: "CC BY 4.0" } }, ...more }] });
function archive({ articles = {}, results = [], limited = 0 } = {}) {
  const asked = [];
  return { asked, get: async (url) => {
    asked.push(url);
    if (!url.includes("api.php")) return { ok: true, arrayBuffer: async () => PNG };
    if (limited-- > 0) return { ok: false, status: 429, headers: new Headers({ "retry-after": "0.01" }) };
    const q = new URL(url).searchParams, titles = (q.get("titles") ?? "").split("|");
    const pages = url.includes("en.wikipedia") ? titles.map((t) => ({ title: t, pageimage: articles[t] })) : q.get("generator") ? results : titles.map((t) => file(t.slice(5)));
    return { ok: true, json: async () => ({ query: { pages } }) };
  } };
}

test("all photos of a talk are asked for in two questions; who took them stays with them", async () => {
  const a = archive({ articles: { "Mount Etna": "Etna.jpg", Lava: "Lava.jpg" }, limited: 1 }), got = await photosFor(["Mount Etna", "Lava", "Mount Etna"], { get: a.get });
  assert.deepEqual([...got.keys()].sort(), ["Lava", "Mount Etna"]);
  assert.equal(got.get("Lava").credit, "Ada & Bo, CC BY 4.0");
  assert.equal(a.asked.filter((u) => u.includes("api.php")).length, 3, "two, and one again after the archive asked for a pause");
});

test("without an article it is searched for; a map is no photo, and no photo comes twice", async () => {
  const a = archive({ results: [file("Map of Etna.jpg"), file("Small.jpg", { width: 300 }), file("Drawing.svg", { mime: "image/svg+xml" }), file("Crater.jpg")] });
  assert.deepEqual(usable([file("Map of Etna.jpg"), file("Crater.jpg")]).map((p) => p.name), ["Crater.jpg"]);
  const got = await photosFor(["crater at night", "crater at noon"], { get: a.get });
  assert.equal(got.get("crater at night").name, "Crater.jpg");
  assert.match(got.get("crater at noon").message, /no free photo/);
});

test("an archive that is too busy is not taken for one that has nothing", async () => {
  const get = async (url) => ({ ok: true, headers: new Headers({ "retry-after": "0.01" }), json: async () => (new URL(url).searchParams.get("generator") ? { error: { code: "cirrussearch-too-busy-error" } } : { query: { pages: [] } }) });
  assert.match((await photosFor(["crater at night"], { get })).get("crater at night").message, /too busy now/);
});

test("a photo that is not found is left out and said; the slide still stands", async () => {
  const a = archive(), { slides, missing } = await withPhotos([{ kind: "photo", title: "A", photo: "Nothing", points: ["one"] }, { kind: "grid", title: "B", points: [{ head: "x", text: "y", photo: "Nothing" }, { head: "z", text: "w" }] }], new Map(), { get: a.get });
  assert.deepEqual([slides[0].kind, slides[1].points[0].photo, missing.length], ["points", undefined, 1]);
  assert.equal(drawAll(lookFor("work"), deck, slides).length, 2);
});

test("the file is a sound presentation, and so is the picture of all slides", () => {
  const dir = mkdtempSync(join(tmpdir(), "slides-")), look = lookFor("ocean"), pages = drawAll(look, deck, SLIDES);
  try {
    for (const [name, data] of [["talk", toFile(deck, pages, look)], ["all", sheet(pages, look)]]) {
      const f = join(dir, `${name}.pptx`);
      execFileSync(process.execPath, ["-e", "require('fs').writeFileSync(process.argv[1], require('fs').readFileSync(0))", f], { input: data });
      execFileSync("/usr/bin/unzip", ["-tq", f]);
      execFileSync("/usr/bin/unzip", ["-q", f, "-d", join(dir, name)]);
      for (const x of ["ppt/presentation.xml", "ppt/slides/slide1.xml", "ppt/theme/theme1.xml", "[Content_Types].xml"]) execFileSync("/usr/bin/xmllint", ["--noout", join(dir, name, x)]);
      const xml = readFileSync(join(dir, name, "ppt/slides/slide1.xml"), "utf8"), ids = [...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => m[1]);
      if (name === "talk") assert.equal(new Set(ids).size, ids.length, "every thing on a slide has a number of its own");
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
