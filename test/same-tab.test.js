// The tab an address goes to (src/agent/same-tab.js).
import test from "node:test";
import assert from "node:assert/strict";
import { tabFor } from "../src/agent/same-tab.js";

const at = (url, draft = null, mine = true) => ({ page: async () => ({ url, title: "t" }), draft: async () => draft, opened: { ownInFront: async () => mine } });
const yt = "https://www.youtube.com/results?search_query=b";

test("a second search on a site stays in its tab", async () => {
  assert.equal(await tabFor(at("https://www.youtube.com/results?search_query=a"), "Safari", yt, { words: "search YouTube for b" }), "same");
  assert.equal(await tabFor(at("https://m.youtube.com/watch?v=1"), "Safari", yt, { words: "" }), "same");
  assert.equal(await tabFor(at("https://www.amazon.fr/s?k=a"), "Safari", "https://www.amazon.com/s?k=b", { words: "" }), "same");
  assert.equal(await tabFor(at(""), "Safari", yt, { words: "" }), "same");
});

test("a new tab for another site, on request, and when something would be lost", async () => {
  assert.equal(await tabFor(at("https://www.wikipedia.org/"), "Safari", yt, { words: "" }), "new");
  assert.equal(await tabFor(at("https://www.wikipedia.org/"), "Safari", yt, { words: "search YouTube in the same tab" }), "same");
  assert.equal(await tabFor(at(yt), "Safari", yt, { words: "search YouTube for b in a new tab" }), "new");
  assert.equal(await tabFor(at(yt, "my comment"), "Safari", yt, { words: "" }), "new");
  assert.equal(await tabFor(at("https://docs.google.com/document/d/abc/edit"), "Safari", "https://docs.google.com/document/create", { words: "" }), "new");
  assert.equal(await tabFor({}, "Safari", yt, { words: "" }), "new");
});

// 27 Dec 2026, test c1: "open the Wikipedia page about otters and the one about tides, each in its own tab" went into the user's own tab, one page over the other.
const own = (url, mine) => at(url, null, mine);
const wiki = (s) => `https://en.wikipedia.org/wiki/${s}`;

test("a page of the user's is never written over by another page of the same site", async () => {
  assert.equal(await tabFor(own(wiki("Hedgehog"), false), "Safari", wiki("Otter"), { words: "open the Wikipedia page about otters" }), "new");
  assert.equal(await tabFor(own(wiki("Main_Page"), false), "Safari", wiki("Otter"), { words: "" }), "new");
  assert.equal(await tabFor(own("https://www.youtube.com/watch?v=1", false), "Safari", yt, { words: "search YouTube for b" }), "new");
  assert.equal(await tabFor(own(wiki("Hedgehog"), false), "Safari", wiki("Otter"), { words: "show me the page about otters in this tab" }), "same");
});

test("two pages that were asked for do not come into one tab, also before the end of the sentence is known", async () => {
  assert.equal(await tabFor(own(wiki("Otter"), true), "Safari", wiki("Tide"), { words: "open the Wikipedia page about otters and the one about tides, each in" }), "new");
  assert.equal(await tabFor(own("https://www.bbc.com/news/articles/a1", true), "Safari", "https://www.bbc.com/news/articles/b2", { words: "" }), "new");
});

test("what Jarvis only passed through is used again", async () => {
  assert.equal(await tabFor(own(wiki("Main_Page"), true), "Safari", wiki("Otter"), { words: "" }), "same");
  assert.equal(await tabFor(own("https://duckduckgo.com/?q=otter", true), "Safari", "https://duckduckgo.com/?q=otter+breath", { words: "" }), "same");
  assert.equal(await tabFor(own("https://www.google.com/maps/search/cafe", true), "Safari", "https://www.google.com/maps/dir/a/b", { words: "" }), "same");
});

test("the next round of GeoGuessr takes the tab of the last one, never the user's own and never a match against others", async () => {
  const next = "https://www.geoguessr.com/maps/world", go = (from, mine = true) => tabFor(own(`https://www.geoguessr.com/${from}`, mine), "Safari", next, { words: "play one game" });
  assert.equal(await go("game/abc"), "same"); assert.equal(await go("maps/world"), "same");
  assert.equal(await go("game/abc", false), "new"); assert.equal(await go("duels/abc"), "new");
});
