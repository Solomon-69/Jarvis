// "Draw Starry Night", "draw Shrek", "draw the Mona Lisa in portrait" drew nothing or the wrong thing (Solomon, 31 Dec 2026): pictures also come from the web's image search, in the shape asked for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findPictures, named, webPictures } from "../src/drawing/pictures.js";
import { searchesForDrawing } from "../src/agent/delegate-tools.js";
import { boardPicture, wantsDrawing } from "../src/drawing/words.js";
import { WAIT_WORDS } from "../src/agent/native-tools/draw.js";

const entry = (m, href) => `<a class="iusc" style="x" m="${JSON.stringify(m).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" onclick="y" href="${href}">`;
const PAGE = [
  entry({ murl: "https://pictures.example/starry-night.jpg", turl: "https://thumbs.example/1", purl: "https://www.museum.example/starry", t: "The Starry Night, 1889" }, "/images/search?view=detailV2&amp;exph=3959&amp;expw=5000&amp;q=x"),
  entry({ murl: "http://plain.example/a.jpg", turl: "https://thumbs.example/2", t: "not safe" }, "/images/search?exph=900&amp;expw=1200"),
  entry({ murl: "https://pictures.example/no-size.jpg", turl: "https://thumbs.example/3", t: "no size" }, "/images/search?q=x"),
  `<a class="iusc" m="{broken" href="/images/search?exph=900&amp;expw=1200">`,
  entry({ murl: "https://pictures.example/tall.jpg", turl: "https://thumbs.example/4", purl: "https://shop.example/p", t: "Tall one &amp; more" }, "/images/search?exph=2000&amp;expw=1200"),
].join("\n");

test("the web's pictures are read from the result page; a broken or unsafe entry is left out", () => {
  const l = webPictures(PAGE);
  assert.deepEqual(l.map((p) => p.url), ["https://pictures.example/starry-night.jpg", "https://pictures.example/tall.jpg"]);
  assert.deepEqual([l[0].width, l[0].height, l[0].from, l[0].small, l[0].web], [5000, 3959, "museum.example", "https://thumbs.example/1", true]);
  assert.equal(l[1].title, "Tall one & more");
  assert.deepEqual(webPictures(""), []); assert.deepEqual(webPictures(null), []);
});

test("the search asks for the shape and hands back that shape first", async () => {
  const asked = [], sources = { web: async (w, o) => { asked.push(o.shape); return webPictures(PAGE); } };
  const tall = await findPictures("Starry Night", { sources, shape: "tall", enough: 5, patient: 5, last: 50 });
  assert.equal(asked[0], "tall"); assert.equal(tall[0].url, "https://pictures.example/tall.jpg"); assert.equal(tall.length, 1);
  const any = await findPictures("Starry Night", { sources, enough: 5, patient: 5, last: 50 });
  assert.equal(any[0].url, "https://pictures.example/starry-night.jpg");
  const wide = await findPictures("Starry Night", { sources: { web: async () => webPictures(PAGE).slice(1) }, shape: "wide", enough: 5, patient: 5, last: 50 });
  assert.equal(wide.length, 1, "nothing wide: the upright one is better than none");
});

test("portrait and landscape are a shape, not part of what is drawn", () => {
  for (const [said, subject, shape] of [
    ["Draw the Mona Lisa in portrait", "the Mona Lisa", "tall"], ["draw a lighthouse in landscape format", "a lighthouse", "wide"], ["draw Shrek, portrait format please", "Shrek", "tall"],
    ["draw a tiger as a wide picture", "a tiger", "wide"], ["paint a mountain landscape in portrait orientation", "a mountain landscape", "tall"],
    ["Draw a portrait of Einstein", "Einstein", undefined], ["draw a landscape", "a landscape", undefined], ["Draw Starry Night.", "Starry Night", undefined],
  ]) { const w = wantsDrawing(said); assert.equal(w?.subject, subject, said); assert.equal(w?.shape, shape, said); }
  assert.deepEqual(wantsDrawing("draw a cat on the left in portrait mode"), { subject: "a cat", place: "left", shape: "tall" });
});

test("the waiting sentence names no time, and a thing that belongs to a name is found by its title", () => {
  assert.doesNotMatch(WAIT_WORDS, /\d|second|minute|ten\b/i);
  assert.equal(named("Iron Man MK5 Helmet Gold Edition", "Iron Man's helmet"), true);
  assert.equal(named("Ben&Ben", "Big Ben"), false);
});

test("a name without an article is drawn on the board too, never searched on the screen", () => {
  for (const w of ["Draw Starry Night.", "draw Shrek", "Draw Mona Lisa", "draw Darth Vader in portrait", "Can you draw Pikachu?", "paint Hogwarts castle", "sketch Iron Man's helmet", "draw mountains at sunset", "draw a lion"]) assert.equal(!!boardPicture([w]), true, w);
  for (const w of ["draw it again", "draw this bigger", "draw attention to the title", "draw a diagram of the process", "Draw conclusions from this", "draw up a list", "draw him a bath", "draw near", "draw blood", "what did you draw", "draw a circle"]) assert.equal(!!boardPicture([w]), false, w);
});

test("a drawing is never looked up where the user sees it, unless they speak of a photo", () => {
  const said = "Draw Starry Night.";
  assert.equal(searchesForDrawing("look_up", { query: "Starry Night painting" }, said), true);
  assert.equal(searchesForDrawing("web_go", { url: "https://www.google.com/search?q=starry+night" }, said), true);
  assert.equal(searchesForDrawing("act", { steps: [{ open: "Safari" }, { type: "starry night van gogh" }] }, said), true);
  assert.equal(searchesForDrawing("search_tab", { text: "reference image" }, "draw a lion"), true);
  assert.equal(searchesForDrawing("draw_picture", { subject: "Starry Night" }, said), false);
  assert.equal(searchesForDrawing("open_app", { app: "Notes" }, said), false);
  assert.equal(searchesForDrawing("look_up", { query: "weather in Paris" }, "draw a lion"), false);
  assert.equal(searchesForDrawing("look_up", { query: "lion photo" }, "draw a lion from a photo you find"), false);
  assert.equal(searchesForDrawing("look_up", { query: "lion" }, "what is a lion"), false);
});
