// Sites and apps opened by their name while the sentence is still being said (src/agent/live/places.js, ahead.js), wherever they stand in it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { wordsOf } from "../src/agent/live/certain.js";
import { placesIn } from "../src/agent/live/places.js";
import { planPart } from "../src/agent/live/plan.js";
import { closeSearchTab, runSearchTab } from "../src/agent/live/search-tab.js";
import { searchesIn } from "../src/agent/live/searches.js";
import { aheadOf } from "../src/agent/live/index.js";
import { runShowApp } from "../src/agent/live/show-app.js";
import { replay } from "./speak-replay.js";

const SONG = JSON.parse(readFileSync(new URL("fixtures/speak-song.json", import.meta.url), "utf8")), SONG_MAKER = "https://musiclab.chromeexperiments.com/Song-Maker/";
const spoken = (text, ms = 250) => wordsOf(text).map((_, i, all) => [i * ms, all.slice(0, i + 1).join(" ")]);
const places = (t) => placesIn(t, planPart).map((p) => `${p.url ?? p.open}${p.app ? ` in ${p.app}` : ""}`);
const calls = (r) => r.did.filter((d) => d.calls).map((d) => ({ at: d.at, ...d.calls[0] }));

test("a site or an app by its name, also as it is misheard, with the browser that was named", () => {
  assert.deepEqual(places("It needs some music. Open songmaker from Chrome Music Lab, and write a tune"), [SONG_MAKER]);
  assert.deepEqual(places("Now let's make a poster, open excaladraw.com in a new tab, make it fill the screen"), ["https://excalidraw.com/"]);
  assert.deepEqual(places("show me how fast you are, go to humanbenchmark.com and do the aim trainer"), ["https://humanbenchmark.com/"]);
  assert.deepEqual(places("Save that as a PDF called Japan plan, in a new folder called Japan on my desktop, then open maps and show me the way"), ["Maps"]);
  assert.deepEqual(places("open Wikipedia in Firefox and read"), ["https://en.wikipedia.org/wiki/Main_Page in Firefox"]);
  assert.deepEqual(places("open Notes, no, TextEdit, and write a poem"), ["TextEdit"]);
});
test("nothing is opened for what is not known, not meant for now, told, asked or written down", () => {
  for (const t of ["go to exampel-bank.com and log in", "When I clap, open Notes and write it down", "if it rains tomorrow, go to YouTube and play jazz", "how do I open Maps on a Mac?", "don't open Maps, just tell me", "make a note saying go to YouTube, and then rest",
    "I go to Google for everything, and I like it", "open the third one and read it", "open the document and save it", "go to the next page and read", "open the front door and go out", "go to sleep and wake up", "open Notes when I clap, please and"]) assert.deepEqual(places(t), [], t);
  assert.deepEqual(searchesIn("When I clap, find the price of the train to Kyoto, and read it", {}).items, []);
});
test("the real sentence: Song Maker opens while the tune is still being described, and stays when a clap is spoken of", async () => {
  const r = await replay(SONG, { understandMs: 800, endAfter: 0 }), made = calls(r), said = SONG.find(([, t]) => /music lab/i.test(t))[0];
  assert.deepEqual(made.map((c) => c.args.url), [SONG_MAKER]);
  assert.ok(made[0].at - said <= 1500, `${made[0].at - said} ms after its name`);
  assert.ok(SONG.at(-1)[0] - made[0].at > 8000, "long before the end");
  assert.deepEqual(r.tabs, [SONG_MAKER]);
  assert.match(r.note, /opened already[^.]*do not open it again\): https:\/\/musiclab/);
  assert.equal(r.end.rest, SONG.at(-1)[1]);
  assert.deepEqual(calls(await replay(SONG, { off: ["places"], endAfter: 0 })), [], "switched off, it waits for the sentence as before");
});
test("'open YouTube when I clap': what was opened too early does not stay", async () => {
  const r = await replay([[0, "Open"], [300, "Open YouTube"], [1700, "Open YouTube when I clap"], [4500, "Open YouTube when I clap."]]);
  assert.deepEqual(r.tabs, []);
});
test("a part Jarvis does by itself in its turn is not done a second time", async () => {
  const r = await replay(spoken("go to YouTube and search for piano music"));
  assert.equal(calls(r).filter((c) => c.args.url === "https://www.youtube.com/").length, 1);
});
test("an app opens behind while something asked for before it is still to be done, and in front otherwise", async () => {
  const one = async (t) => calls(await replay([...spoken(t)], { endAfter: 0 })).find((c) => c.name === "show_app")?.args;
  assert.deepEqual(await one("Compare the two newest phones for me by their price, then open Maps and show me the way to the shop"), { app: "Maps", behind: true });
  assert.deepEqual(await one("It is nice here. Open Maps and show me the way to the shop with the best shoes"), { app: "Maps" });
  const opened = [];
  await runShowApp({ app: "Maps", behind: true }, { rt: {}, front: async () => ({ name: "TextEdit" }), open: async (name, o) => opened.push([name, o]), busy: {} });
  assert.deepEqual(opened, [["Maps", { front: false }]]);
});
test("a single letter is the start of a name, not one to look for", async () => {
  const r = await replay([[0, "In Safari find the opening hours of"], [300, "In Safari find the opening hours of T"], [1800, "In Safari find the opening hours of Team Lab planets."], [3500, "In Safari find the opening hours of Team Lab planets. Keep"]]);
  assert.deepEqual(r.did.filter((d) => d.calls).map((d) => d.words), ["look up Team Lab planets opening hours"]);
});
test("'quick question' presses nothing", () => { assert.equal(planPart("Quick question", {}), null); });
test("the tab of a known site opens and closes by its address; an address nobody listed does not", async () => {
  const went = [], rt = { engine: { x: { page: async () => null, go: async (app, url, o) => went.push([app, url, o.newTab]) } } };
  assert.match((await runSearchTab({ url: SONG_MAKER, app: "Safari" }, { rt })).text, /^ok: musiclab/);
  assert.match((await runSearchTab({ url: "https://example.org/", app: "Safari" }, { rt })).text, /^error/);
  assert.deepEqual(went, [["Safari", SONG_MAKER, true]]);
  let script = "";
  await closeSearchTab({ url: SONG_MAKER }, { script: async (s) => { script = s; return "1"; } });
  assert.match(script, /u starts with "https:\/\/musiclab\.chromeexperiments\.com\/Song-Maker"/);
});
test("searches and places are switched off each by itself, by its setting", () => {
  const found = (agent) => { process.env.OPENSKYDIVE_SPEAK_SEARCH = process.env.OPENSKYDIVE_SPEAK_PLACES = "1"; const t = {}, a = aheadOf({ rt: { cfg: { agent } } }, { act: async () => ({ ok: true }), log() {} }); a?.heard(t, "Open Song Maker, and find the best ramen in Tokyo, and then", { final: true }); return t.ahead?.opened.map((o) => o.q) ?? null; };
  assert.deepEqual([found({}), found({ speakSearch: false }), found({ speakPlaces: false }), found({ speakSearch: false, speakPlaces: false })], [["Song Maker", "best ramen in Tokyo"], ["Song Maker"], ["best ramen in Tokyo"], null]);
});
