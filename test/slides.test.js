// Presentations (src/slides/): whatever the content, nothing leaves the page, nothing lies on something else, and everything can be read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LOOKS, contrast, lookFor, onTop } from "../src/slides/looks.js";
import { drawSlide } from "../src/slides/kinds.js";
import { changed, drawAll, ready, sheet, toFile, withPhotos } from "../src/slides/talk.js";
import { photosFor, usable } from "../src/slides/photos.js";
import { Page, pptx } from "../src/slides/draw.js";
import { arrange } from "../src/slides/gallery.js";
import { DelegateTools } from "../src/agent/delegate-tools.js";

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
  assert.throws(() => ready([{ kind: "chart", title: "A" }]), /slide 1: there is no kind chart/);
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

test("an article whose top picture is too small gives another of its own, by its name; the search that is too busy is not needed", async () => {
  const asked = [];
  const get = async (url) => {
    if (!url.includes("api.php")) return { ok: true, arrayBuffer: async () => PNG };
    const q = new URL(url).searchParams, wiki = url.includes("en.wikipedia"), say = (pages) => ({ ok: true, headers: new Headers({ "retry-after": "0.01" }), json: async () => ({ query: { pages } }) });
    if (wiki) return say([{ title: "Bell Rock Lighthouse", pageimage: "Tiny.jpg", images: ["Other tower.jpg", "Bell Rock Lighthouse painting.jpg", "Bell Rock map.png", "Lighthouse on Bell Rock 2019.jpg"].map((t) => ({ title: `File:${t}` })) }, { title: "No such thing", missing: true }]);
    if (q.get("generator")) return { ...say([]), json: async () => ({ error: { code: "cirrussearch-too-busy-error" } }) };
    asked.push(q.get("titles"));
    return say([file("Tiny.jpg", { width: 500, height: 400 }), file("Lighthouse on Bell Rock 2019.jpg")]);
  };
  const got = await photosFor(["Bell Rock Lighthouse", "No such thing"], { get });
  assert.equal(got.get("Bell Rock Lighthouse").name, "Lighthouse on Bell Rock 2019.jpg");
  assert.deepEqual(asked, ["File:Tiny.jpg|File:Lighthouse on Bell Rock 2019.jpg"], "one question for all of them, without maps and paintings");
  assert.match(got.get("No such thing").message, /“No such thing”: the photo search is too busy now/);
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

test("the tool: saves, changes the same file, and leaves a file alone that the user has changed since", async () => {
  const home = mkdtempSync(join(tmpdir(), "slides-home-"));
  process.env.OPENSKYDIVE_TALK_FILE = join(home, "talk.json");
  const ctx = { home, run: async () => "", get: archive({ articles: { Honey: "Honey.jpg" } }).get }, first = { title: "Bees: a year", slides: [{ kind: "cover" }, { kind: "points", title: "A", points: ["one", "two"] }] };
  try {
    const { runSlides } = await import("../src/agent/native-tools/slides.js"), made = await runSlides(first, ctx);
    assert.match(made.text, /^ok: 2 slides saved as ~\/Documents\/Bees- a year\.pptx/);
    const next = await runSlides({ change: [{ after: 2, add: { kind: "photo", title: "B", photo: "Honey", points: ["x"] } }] }, ctx);
    assert.match(next.text, /^ok: 3 slides/);
    assert.equal(next.file, made.file);
    writeFileSync(made.file, "changed by the user");
    const third = await runSlides({ change: [{ slide: 2, remove: true }] }, ctx);
    assert.notEqual(third.file, made.file);
    assert.equal(readFileSync(made.file, "utf8"), "changed by the user");
    assert.match((await runSlides({ change: [{ slide: 2, set: { points: [long.repeat(30)] } }] }, ctx)).text, /^error: no file yet\. slide 2: /);
  } finally { delete process.env.OPENSKYDIVE_TALK_FILE; rmSync(home, { recursive: true, force: true }); }
});

test("the picture of all slides reaches Claude with the answer", async () => {
  const home = mkdtempSync(join(tmpdir(), "slides-home-")), before = process.env.HOME;
  Object.assign(process.env, { HOME: home, OPENSKYDIVE_TALK_FILE: join(home, "talk.json") });
  const preview = async (cmd, args) => { if (cmd.endsWith("qlmanage")) writeFileSync(join(args[args.indexOf("-o") + 1], "all.pptx.png"), PNG); return ""; };
  const run = { rules: {}, rt: {}, said: [], emit() {}, status() {}, nativeExec: preview };
  try {
    const out = await DelegateTools.prototype.direct.call(run, "slides", { title: "Bees", slides: [{ kind: "cover" }] });
    assert.match(out.content[0].text, /^ok: 1 slides saved/);
    assert.deepEqual([out.content[1]?.type, out.content[1]?.mimeType, out.content[1]?.data], ["image", "image/png", PNG.toString("base64")]);
  } finally { process.env.HOME = before; delete process.env.OPENSKYDIVE_TALK_FILE; rmSync(home, { recursive: true, force: true }); }
});

test("other names for a field are understood; what cannot be shown is said, never dropped", () => {
  const one = (s) => ready([s])[0], fails = (s, re) => assert.throws(() => ready([s]), re, JSON.stringify(s));
  assert.deepEqual(one({ title: "A", rows: { Height: "3 km" } }), { kind: "facts", title: "A", rows: [["Height", "3 km"]] });
  assert.deepEqual(one({ title: "A", rows: ["Height: 3 km"] }).rows, [["Height", "3 km"]]);
  assert.deepEqual(one({ title: "A", numbers: [{ value: 12, label: "bees" }] }).numbers, [{ n: "12", text: "bees" }]);
  assert.equal(one({ quote: "Be kind." }).text, "Be kind.");
  assert.deepEqual(one({ kind: "sources", points: ["a book"] }).lines, ["a book"]);
  assert.deepEqual(one({ title: "A", points: [{ heading: "B", body: "c" }, "d"] }).points.map((p) => [p.head, p.text]), [["B", "c"], ["", "d"]]);
  assert.equal(one({ title: "A", photo: " Mount Etna ", points: ["x"] }).photo, "Mount Etna");
  assert.equal(one({ kind: "points", title: "A", photo: "Etna", points: ["x"] }).kind, "photo");
  fails({ kind: "grid", title: "A" }, /slide 1: points: 0 given, 2 to 8/);
  fails({ kind: "grid", title: "A", photo: "Etna", points: ["a", "b"] }, /grid does not show photo/);
  fails({ kind: "photo", title: "A", photo: "Etna", points: [{ text: "x", at: ["left", "top"] }] }, /at has to be/);
  fails({ kind: "photo", title: "A", photo: "Etna", points: [{ text: "x", at: [50, 60] }] }, /at has to be/);
  fails({ title: "A", photo: { name: "Etna" }, points: ["x"] }, /photo has to be words/);
  fails({ title: "A", points: ["x"], chart: [1, 2] }, /points does not show chart/);
  fails({ points: ["x"] }, /the title is missing/);
  assert.throws(() => changed([{ title: "a" }], [{ slide: 1, title: "New" }]), /needs set, add, remove or to/);
});

test("photographers who have no room on their slide are named on the last one", () => {
  const six = { kind: "grid", title: "Six", points: points(6).map((p, i) => ({ ...p, text: "short", photo: { ...photo(900 + i, 700), credit: `A photographer with quite a long name ${i}, CC BY-SA 4.0` } })) };
  const pages = drawAll(lookFor("gallery"), deck, [{ kind: "cover" }, six, { kind: "sources", lines: ["a book"] }]), last = pages.at(-1).items.map((t) => t.text).join("\n");
  assert.equal(pages.length, 3);
  assert.match(last, /a book\nPhotos on slide 2: .*long name 0.*long name 5, CC BY-SA 4\.0/);
  assert.equal(drawAll(lookFor("gallery"), deck, [{ kind: "cover" }, six]).length, 3, "a slide for it when there is none");
});

test("a new talk that has to be put right never takes the file of the one before; a change that fails is kept whole", async () => {
  const home = mkdtempSync(join(tmpdir(), "slides-home-"));
  process.env.OPENSKYDIVE_TALK_FILE = join(home, "talk.json");
  const ctx = { home, run: async () => "", get: archive().get }, page = (title, text) => ({ kind: "points", title, points: [text] });
  try {
    const { runSlides } = await import("../src/agent/native-tools/slides.js"), a = await runSlides({ title: "A", slides: [page("one", "x"), page("two", "y"), page("three", "z")] }, ctx), before = readFileSync(a.file);
    assert.match((await runSlides({ change: [{ slide: 1, remove: true }, { slide: 2, set: { points: [long.repeat(30)] } }] }, ctx)).text, /^error: no file yet\. slide 1: /);
    assert.match((await runSlides({ change: [{ slide: 1, set: { points: ["short"] } }] }, ctx)).text, /^ok: 2 slides/, "the slide that was taken out stays out");
    const kept = readFileSync(a.file);
    assert.match((await runSlides({ title: "B", slides: [page("one", long.repeat(30))] }, ctx)).text, /^error: no file yet/);
    const b = await runSlides({ change: [{ slide: 1, set: { points: ["short"] } }] }, ctx);
    assert.notEqual(b.file, a.file);
    assert.deepEqual([readFileSync(a.file).equals(kept), kept.equals(before)], [true, false]);
    const stop = new AbortController(), get = async (...x) => { stop.abort(); return ctx.get(...x); };
    await assert.rejects(runSlides({ title: "C", slides: [{ title: "x", photo: "Honey bee", points: ["y"] }] }, { ...ctx, get, signal: stop.signal }));
  } finally { delete process.env.OPENSKYDIVE_TALK_FILE; rmSync(home, { recursive: true, force: true }); }
});

// 27 Dec 2026: the photos were called .jpeg, the list of kinds knew only .jpg. The Mac's preview showed them all the same, Google Slides left every one out.
test("every kind of file in a presentation stands in its list of kinds", async () => {
  const JPEG = Buffer.from("ffd8ffe000104a46494600010100000100010000ffc0000b080400060001011100ffd9", "hex");
  const got = await photosFor(["Mount Etna"], { get: async (url) => (url.includes("api.php") ? archive({ articles: { "Mount Etna": "Etna.jpg" } }).get(url) : { ok: true, arrayBuffer: async () => JPEG }) });
  const photo = got.get("Mount Etna"), page = new Page(lookFor("nature")); page.picture(photo, 0, 0, 100, 100);
  const parts = pptx([page], { title: "T", look: page.look }), kinds = [...String(parts[0][1]).matchAll(/Extension="(\w+)"/g)].map((m) => m[1]);
  assert.ok(parts.some(([name]) => name.startsWith("ppt/media/")));
  for (const [name] of parts.slice(1)) assert.ok(kinds.includes(name.split(".").pop()), `${name} has no kind`);
});

test("several photos: whole rows of one height, inside the slide, no words over a photo, a quarter cut off at most", () => {
  for (const as of [[1.5], [1.5, 1.5], [0.7, 1.5], [1.5, 1.5, 1.5], [0.75, 0.75, 1.5], [1.3, 0.8, 1.3, 1.5], [0.7, 0.75, 0.8, 0.75], [1.5, 1.4, 0.7, 1.8, 1], [1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5]]) {
    const { cells, c } = arrange(as, as.map(() => "The old roofs of the town, seen today"), 852, 334, "Lora");
    assert.equal(cells.length, as.length);
    cells.forEach((q, i) => {
      assert.ok(q.x >= 0 && q.x + q.w <= 852.5 && q.y >= 0 && q.y + q.h + c <= 334.5, `${as}: ${JSON.stringify(q)}`);
      const have = as[i], want = q.w / q.h; assert.ok(Math.min(have, want) / Math.max(have, want) >= 0.745, `${as}: photo ${i + 1} loses more than a quarter`);
      cells.slice(i + 1).forEach((o) => assert.ok(o.x >= q.x + q.w - 0.5 || q.x >= o.x + o.w - 0.5 || o.y >= q.y + q.h + c - 0.5 || q.y >= o.y + o.h + c - 0.5, `${as}: photos over each other`));
    });
  }
});

test("a change that means well is understood: another kind, photos sent as points, a place whose slide went away", () => {
  const all = [{ kind: "cover" }, { kind: "grid", title: "World", points: [{ head: "a" }, { head: "b" }], so: "s" }, { kind: "points", title: "End", points: ["x"] }];
  const [, turned] = ready(changed(all, [{ slide: 2, set: { kind: "photos", points: [{ photo: "ENIAC", head: "February", text: "a computer" }, { photo: "Vespa", text: "new" }] } }]));
  assert.deepEqual(turned.photos, [{ photo: "ENIAC", caption: "February: a computer" }, { photo: "Vespa", caption: "new" }]);
  assert.equal(turned.so, undefined);
  assert.deepEqual(changed(all, [{ slide: 2, remove: true }, { after: 2, add: { title: "New" } }]).map((s) => s.title ?? s.kind), ["cover", "New", "End"]);
  assert.throws(() => changed(all, [{ slide: 2, remove: true }, { slide: 2, remove: true }]), /no slide 2/);
});
