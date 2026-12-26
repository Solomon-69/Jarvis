// The tab an address goes to (src/agent/same-tab.js).
import test from "node:test";
import assert from "node:assert/strict";
import { tabFor } from "../src/agent/same-tab.js";

const at = (url, draft = null) => ({ page: async () => ({ url, title: "t" }), draft: async () => draft });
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
