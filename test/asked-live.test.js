import { test } from "node:test";
import assert from "node:assert/strict";
import { searchesIn } from "../src/agent/live/searches.js";
import { placesIn } from "../src/agent/live/places.js";
import { planPart } from "../src/agent/live/plan.js";
import { single, siteThere } from "../src/agent/live/no-such-site.js";
import { runSearchTab } from "../src/agent/live/search-tab.js";
import { tabFor } from "../src/agent/same-tab.js";
import { runWebGo, runWebThere } from "../src/agent/live/web-tools.js";

const looks = (t) => searchesIn(t).items.map((x) => (x.closed ? x.q : `${x.q} …`)), goes = (t) => placesIn(t, planPart).map((x) => x.url ?? x.open);

test("a thing to look up can be said as a question, and several in one sentence", () => {
  const said = "I'm taking my mum to Edinburgh for a weekend in spring, so please look up how tall Arthur's Seat is, and look up how many steps the Scott Monument has, then open Google Maps at the Royal Mile, and when you've got all of that, write both answers";
  assert.deepEqual(looks(said), ["how tall Arthur's Seat is", "how many steps the Scott Monument has"]);
  assert.deepEqual(goes(said), ["https://www.google.com/maps/search/Royal%20Mile"]);
  assert.deepEqual(looks("Can you look up who wrote Middlemarch, and find out how old the Sphinx is."), ["who wrote Middlemarch", "how old the Sphinx is"]);
  assert.deepEqual(looks("Google where the Bayeux Tapestry is kept and open Google Maps at Covent Garden."), ["where the Bayeux Tapestry is kept"]);
  assert.deepEqual(looks("Search for how to fold a fitted sheet, then open YouTube."), ["how to fold a fitted sheet"]);
});
test("a question is for the web wherever one is, a plain search is for the site that is open", () => {
  const q = "and for my sister look up how many islands the Faroe Islands have, and find";
  for (const at of [{}, { site: "google maps" }, { app: "Notes" }]) assert.deepEqual(searchesIn(q, at).items.map((x) => x.q), ["how many islands the Faroe Islands have"]);
  assert.deepEqual(searchesIn("search for how to fold a fitted sheet, then", { site: "youtube" }).items, []);
  assert.deepEqual(searchesIn("look up the height of Ben Nevis, then", { site: "youtube" }).items, []);
  assert.deepEqual(looks("look up how tall is, and find"), []);
  assert.deepEqual(looks("I made this for my sister look up how tall Ben Nevis is, and"), []);
});
test("a place on the map opens in a tab of its own and is not written over", async () => {
  const went = [], url = "https://www.google.com/maps/search/Rossio%20Square", x = { page: async () => ({ url: "https://www.google.com/search?q=a", title: "t" }), go: async (a, u, o) => { went.push([u, o.newTab]); return true; } };
  assert.match((await runSearchTab({ url, app: "Safari" }, { rt: { engine: { x } } })).text, /^ok/);
  assert.deepEqual(went, [[url, true]]);
const own = { page: async () => ({ url, title: "Rossio" }), opened: { ownInFront: async () => true } };
  assert.equal(await tabFor(own, "Safari", "https://www.google.com/search?q=a", { words: "" }), "new");
  assert.equal(await tabFor(own, "Safari", "https://www.google.com/maps/search/Galata%20Bridge", { words: "" }), "new");
  assert.equal(await tabFor(own, "Safari", "https://www.google.com/maps/dir/Rossio/Belem", { words: "" }), "same");
});
test("the question is taken once something else has begun after it", () => {
  assert.deepEqual(looks("please look up how tall Arthur's"), []);
  assert.deepEqual(looks("look up how tall Arthur's Seat is and"), []);
  assert.deepEqual(looks("look up how tall Arthur's Seat is and find"), ["how tall Arthur's Seat is"]);
});
test("the person's own things, what was said before and words to be written down are not looked up", () => {
  for (const t of ["Look up how it works.", "Look up what I wrote yesterday.", "Find out why my Mac is slow.", "Look up how much my notes say about rent.", "Find out who is coming, and tell me.", "Write a note saying look up how tall Big Ben is.", "What did he look up when the lights went out?"]) assert.deepEqual(looks(t), [], t);
  assert.deepEqual(goes("Open Google Maps at my house."), []);
});

const names = (...there) => async (h) => { if (there.includes(h)) return { address: "1.2.3.4" }; throw Object.assign(new Error("no"), { code: "ENOTFOUND" }); };
test("an address that was heard wrong: the one that exists, or none is opened", async () => {
  assert.deepEqual(single("playtoweroofhanoi.com"), ["playtowerofhanoi.com"]);
  const find = names("www.apple.com", "playtowerofhanoi.com", "bookshop.org");
  assert.deepEqual(await siteThere("https://playtoweroofhanoi.com/", { find }), { url: "https://playtowerofhanoi.com/", was: "playtoweroofhanoi.com" });
  assert.deepEqual(await siteThere("https://bookshop.org/a", { find }), {});
  assert.deepEqual(await siteThere("https://memmozzor.com", { find }), { none: "memmozzor.com" });
  assert.deepEqual(await siteThere("https://playtoweroofhanoi.com", { find: names() }), {}, "without a network nothing is known");
  assert.deepEqual(await siteThere("http://localhost:3000", { find }), {});
});
test("two addresses that could be meant: neither is guessed", async () => {
  assert.deepEqual(await siteThere("https://boookkeep.com", { find: names("www.apple.com", "bookkeep.com", "booo" + "keep.com") }), { none: "boookkeep.com" });
});
test("web_go says what was opened instead, and opens nothing for a name that does not exist", async () => {
  const went = [], rt = { siteFind: names("www.apple.com", "playtowerofhanoi.com"), engine: { x: { page: async () => ({ url: went.at(-1) ?? "favorites://", title: "Tower of Hanoi", loaded: true }), go: async (app, u) => { went.push(u); return true; } } } };
  assert.match((await runWebGo({ url: "https://playtoweroofhanoi.com" }, { rt })).text, /playtowerofhanoi\.com is loading \(heard as playtoweroofhanoi\.com/);
  assert.match((await runWebThere({ url: "https://playtoweroofhanoi.com" }, { rt })).text, /^ok/);
  assert.match((await runWebGo({ url: "https://memmozzor.com" }, { rt })).text, /^error: there is no website at memmozzor\.com/);
  assert.equal(went.length, 1);
});
