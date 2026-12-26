// "Search YouTube for red bicycles": one address, no model (src/agent/live/sites.js, instant.js).
import test from "node:test";
import assert from "node:assert/strict";
import { siteSearch } from "../src/agent/live/sites.js";
import { instantPlan } from "../src/agent/instant.js";

const url = (s) => siteSearch(s)?.url.replace(/^https:\/\/(?:www\.|en\.)?/, "") ?? null;
test("a search on a site that is named goes straight there, however it is said", () => {
  assert.equal(url("search YouTube for red bicycle"), "youtube.com/results?search_query=red%20bicycle");
  assert.equal(url("now search Amazon for blue kettle"), "amazon.com/s?k=blue%20kettle");
  assert.equal(url("look up cats on Reddit."), "reddit.com/search/?q=cats");
  assert.equal(url("search Wikipedia for cats in Paris"), "wikipedia.org/wiki/Special:Search?search=cats%20in%20Paris");
  assert.equal(url("open YouTube and search for piano"), "youtube.com/results?search_query=piano");
});
test("what goes on after the search, an app and a place are left to somebody who reads", () => {
  for (const s of ["search YouTube for lofi and play the first one", "search for a jazz mix on Spotify", "find a restaurant in Paris", "search my notes for lunch"]) assert.equal(url(s), null, s);
  if (process.platform === "darwin") assert.equal(instantPlan("search eBay for old cameras then open TextEdit")?.rounds.length, 2);
});
