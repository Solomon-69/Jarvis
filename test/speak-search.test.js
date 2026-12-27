// Searches opened by rule while the user still speaks (src/agent/live/searches.js, ahead.js, search-tab.js): which words are one, when each is
// opened, and that none is opened twice or for words that ask for nothing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Certain, alike, wordsOf } from "../src/agent/live/certain.js";
import { closeSearchTab, runSearchTab } from "../src/agent/live/search-tab.js";
import { searchesIn } from "../src/agent/live/searches.js";
import { replay } from "./speak-replay.js";

const JAPAN = JSON.parse(readFileSync(new URL("fixtures/speak-japan.json", import.meta.url), "utf8"));
const asks = (t, at) => searchesIn(t, at).items.map((i) => i.q);
const opened = (r) => r.did.filter((d) => d.calls?.[0]?.name === "search_tab").map((d) => new URL(d.calls[0].args.url).searchParams.get("q"));
const left = (r) => r.tabs.map((u) => new URL(u).searchParams.get("q"));
/** A sentence said word by word, `ms` apart. */
const spoken = (text, ms = 250) => wordsOf(text).map((_, i, all) => [i * ms, all.slice(0, i + 1).join(" ")]);

test("a word is certain once two readings in a row agree on it", () => {
  const c = new Certain();
  assert.equal(c.next("find today's euro to yen."), 0);
  assert.equal(c.next("find today's euro to yen rate."), 5);
  assert.equal(c.next("Find today's euro to yen rate the price"), 6);
  assert.equal(c.next("Find today's euro to yen rate, the prize of"), 7);
  assert.equal(c.next("Find today's", { whole: true }), 2);
});
test("a name that keeps changing does not hold up the words after it", () => {
  const c = new Certain();
  c.next("of Fashimi Inari. Keep each one open");
  assert.equal(c.next("of Fashimi Nari. Keep each one open in"), 7);
});
test("the same name, however it is spelt; another name is another", () => {
  assert.ok(alike("He Maji Castle", "Himaji Castle") && alike("Fashimi Nari", "Fushimi Inari"));
  assert.ok(!alike("Nara", "Kobe") && !alike("Nara", "Nada") && !alike("room 12", "room 13") && !alike("Himeji Castle", "Osaka Castle"));
});

test("a list is one search for each, with what is asked about them", () => {
  const r = searchesIn("In Safari, find today's euro to yen rate, the price of the bullet train from Tokyo to Kyoto, and the opening hours and ticket prices of teamLab Planets, Himeji Castle and Fushimi Inari. Keep each one open in its own tab. Then make a TextEdit document with the opening hours and the price for both of us.");
  assert.equal(r.app, "Safari");
  assert.deepEqual(r.items.map((i) => i.q), ["today's euro to yen rate", "bullet train from Tokyo to Kyoto price", "teamLab Planets opening hours and ticket prices", "Himeji Castle opening hours and ticket prices", "Fushimi Inari opening hours and ticket prices"]);
  assert.deepEqual(asks("Find the weather in Paris, Rome and Berlin"), ["Paris weather", "Rome weather", "Berlin weather"]);
  assert.deepEqual(asks("find the price of the Shinkansen, then the opening hours of Nijo Castle, also the weather in Kyoto. Then write it down"), ["Shinkansen price", "Nijo Castle opening hours", "Kyoto weather"]);
  assert.equal(searchesIn("Find the ticket price of the Louvre in Chrome and write it down").app, "Google Chrome");
});
test("a name with an 'and' in it is one name", () => {
  assert.deepEqual(asks("find the opening hours of the Victoria and Albert Museum"), ["Victoria and Albert Museum opening hours"]);
  assert.deepEqual(asks("find the opening hours of Dolce and Gabbana in Paris"), ["Dolce and Gabbana in Paris opening hours"]);
  assert.deepEqual(asks("find the opening hours of Himeji Castle and Nara Park and make a note"), ["Himeji Castle opening hours", "Nara Park opening hours"]);
  assert.equal(searchesIn("find the opening hours of the Victoria and").items.some((i) => i.closed), false);
});
test("words that ask for no search on the web open none", () => {
  for (const t of ["I find it nice", "I find the weather nice today", "Where do I find the opening hours of the Louvre?", "Did you find the price of the train?", "I can't find the price of the tickets", "don't find the price of milk",
    "the price of milk is too high", "find my keys note", "find the file called budget", "find the invoice from the plumber", "find the first video", "find the price of it", "find out why the sky is blue", "check the box and press OK",
    "make a note saying find the price of milk", "write an email to Anna and find the price of milk", "open Notes and find the shopping list", "find piano music on YouTube", "find", "find the price of"]) assert.deepEqual(asks(t), [], t);
  assert.deepEqual(asks("find the price of the best bike", { site: "amazon" }), [], "the sentence is at another site");
  assert.deepEqual(asks("find the best ramen", { app: "Maps" }), []);
  assert.deepEqual(asks("Can you find the price of the bullet train?"), ["bullet train price"], "asked politely, it is one");
});

test("the real sentence: the first search within 1.5 s of its words, five in all, each once", async () => {
  const r = await replay(JAPAN, { understandMs: 800, off: ["claude"] }), said = JAPAN.find(([, t]) => /euro to yen rate/i.test(t))[0], first = r.did.find((d) => d.calls);
  assert.ok(first.at - said <= 1500, `${first.at - said} ms`);
  assert.equal(opened(r).length, 5, opened(r).join(" | "));
  assert.deepEqual(left(r), opened(r));
  assert.ok(r.did.filter((d) => d.calls).every((d) => d.calls[0].args.app === "Safari"));
  assert.ok(r.did.filter((d) => d.calls).at(-1).at < r.last - 10_000, "all of them long before the sentence is over");
  assert.match(r.note, /Never search for the same words again.*look_up.*tabs/);
});
test("no search is made twice: not by rule and by Jarvis's own way of searching, not when the reading flips", async () => {
  const one = await replay([...spoken("look up the height of the Eiffel Tower"), [1900, "look up the height of the Eiffel Tower.", { quiet: true }]], { endAfter: 900 });
  assert.equal(one.did.filter((d) => /^(?:web_go|search_tab)$/.test(d.calls?.[0]?.name)).length, 1, JSON.stringify(one.did));
  const flips = ["Himaji", "Himagi", "Himaji", "Himeji", "Himaji", "Himeji"].map((n, i) => [3000 + i * 500, `find the opening hours of ${n} Castle and Nara Park. Keep them open`]);
  assert.equal(opened(await replay([...spoken("find the opening hours of"), ...flips])).length, 2);
});
test("a word heard wrong and put right: the wrong tab does not stay", async () => {
  const r = await replay([[0, "find the opening hours of Team Land and"], [500, "find the opening hours of Team Land and the"], [1000, "find the opening hours of Team Land and the price of"], [2500, "find the opening hours of Osaka Castle and the price of ramen"], [3000, "find the opening hours of Osaka Castle and the price of ramen."]]);
  assert.deepEqual(left(r).sort(), ["Osaka Castle opening hours", "ramen price"]);
});
test("who stops in the middle of a sentence gets no half search", async () => {
  const r = await replay([...spoken("find the price of the bullet train from Tokyo to"), [2600, "find the price of the bullet train from Tokyo to", { quiet: true }]], { endAfter: 5000 });
  assert.deepEqual(opened(r), []);
});
test("a take that is thrown away closes what it opened", async () => {
  const steps = spoken("find the opening hours of Himeji Castle and Nara Park and then").concat([[4000, "find the opening hours of Himeji Castle and Nara Park and then make"]]);
  const r = await replay(steps, { endAfter: 10, make: () => ({}) }), live = r.live;
  assert.equal(left(r).length, 2);
  live.heard("x", "find the opening hours of Nijo Castle and make"); live.heard("x", "find the opening hours of Nijo Castle and make a");
  live.drop("x");
  assert.equal(left(r).length, 2);
});
test("the parts switched off do nothing", async () => { assert.deepEqual(opened(await replay(JAPAN, { off: ["search"] })), []); });

test("the tab: a new one each time, an empty one used up by the first, and only that search is closed", async () => {
  const went = [], rt = (url) => ({ engine: { x: { page: async () => ({ url, title: "t" }), go: async (app, u, o) => { went.push([app, new URL(u).searchParams.get("q"), o.newTab]); return true; } } } });
  const url = "https://www.google.com/search?q=yen%20rate";
  await runSearchTab({ url, app: "Safari", first: true }, { rt: rt("favorites://") });
  await runSearchTab({ url, app: "Safari" }, { rt: rt("favorites://") });
  await runSearchTab({ url, app: "Safari", first: true }, { rt: rt("https://www.google.com/search?q=other") });
  assert.deepEqual(went, [["Safari", "yen rate", false], ["Safari", "yen rate", true], ["Safari", "yen rate", true]]);
  assert.match((await runSearchTab({ url: "https://evil.example/?q=x" }, { rt: rt("") })).text, /^error/);
  let script = "";
  assert.equal((await closeSearchTab({ url }, { script: async (s) => { script = s; return "1"; } })).ok, true);
  assert.match(script, /q=yen%20rate/); assert.match(script, /q=yen\+rate/);
  assert.equal((await closeSearchTab({ url }, { script: async () => "0" })).ok, false);
  assert.equal((await closeSearchTab({ url, app: "Firefox" }, { script: async () => assert.fail("no script for another browser") })).ok, false);
});
