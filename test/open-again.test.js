// An address Jarvis opened a moment ago comes to the front instead of opening twice (src/agent/open-again.js).
import test from "node:test";
import assert from "node:assert/strict";
import { about, openAgain, samePage } from "../src/agent/open-again.js";
import { Opened } from "../src/agent/opened.js";
import { leadsTo } from "../src/agent/live/split.js";

const MAP = "https://www.google.com/maps/search/Galata+Bridge+Istanbul";
/** A browser window with three tabs, of which Jarvis opened the ones in `own`. */
function safari({ own = { k2: MAP }, talk = "a" } = {}) {
  const s = { clicked: [], talk, tabs: [{ key: "k1", window: 1, app: "Safari", title: "My own page", active: false }, { key: "k2", window: 1, app: "Safari", title: "Galata Bridge - Google Maps", active: false }, { key: "k3", window: 1, app: "Safari", title: "Faroe Islands - Wikipedia", active: true }] };
  const book = new Opened({ op: async () => structuredClone({ windows: [{ id: 1, app: "Safari", bundle: "com.apple.Safari", title: "x", seen: true }], tabs: s.tabs, asked: ["com.apple.Safari"], apps: [] }), talk: () => s.talk });
  for (const [tab, url] of Object.entries(own)) book.made({ tab, in: 1 }, url);
  s.x = { opened: book, ax: async () => ["0 standard window Safari", ...s.tabs.map((t, i) => `\t${i + 10} radio button ${t.title}`)].join("\n"), click: async (_a, n) => { s.clicked.push(n); s.tabs.forEach((t, i) => { t.active = i === n - 10; }); }, page: async () => ({ title: s.tabs.find((t) => t.active).title }) };
  return s;
}
const go = (s, url = MAP, words = "open Google Maps at the Galata Bridge") => openAgain(s.x, "Safari", url, { words });

test("the tab comes to the front, and nothing is opened", async () => {
  const s = safari();
  assert.equal(await go(s), "Galata Bridge - Google Maps"); assert.deepEqual(s.clicked, [11]);
  assert.equal(await go(s), "Galata Bridge - Google Maps"); assert.deepEqual(s.clicked, [11], "it is in front already");
});
test("a new tab for the user's own page, another address, another conversation, a tab that shows something else by now, and on request", async () => {
  assert.equal(await go(safari({ own: {} })), null);
  assert.equal(await go(safari(), "https://www.google.com/maps/search/Rossio+Square"), null);
  const later = safari(); later.talk = "b"; assert.equal(await go(later), null);
  const moved = safari(); moved.tabs[1].title = "Hotels in Rome"; assert.equal(await go(moved), null); assert.deepEqual(moved.clicked, []);
  const gone = safari(); gone.tabs.splice(1, 1); assert.equal(await go(gone), null);
  for (const w of ["open that page again", "open the Galata Bridge in a new tab", "reload the map"]) assert.equal(await go(safari(), MAP, w), null, w);
});
test("one address, written in two ways, and what it is about", () => {
  assert.ok(samePage("https://www.google.com/maps/search/Galata%20Bridge", "https://google.com/maps/search/Galata+Bridge/")); assert.ok(!samePage("https://a.org/x", "https://a.org/y")); assert.ok(!samePage(null, "https://a.org"));
  assert.deepEqual(about("https://en.wikipedia.org/wiki/Faroe_Islands"), ["faroe", "islands"]); assert.deepEqual(about("https://www.google.com/search?q=blue+mosque+istanbul"), ["blue", "mosque", "istanbul"]); assert.deepEqual(about("https://example.org/"), []);
});
test("a few words for whom, then something to look up", () => {
  for (const t of ["And for my sister, look up how many islands the Faroe Islands have", "For Dad look up how long the Seikan Tunnel is", "As for my brother, find out when it opens", "And while you're at it, find out when the Louvre opens", "One more thing, look up how tall it is"]) assert.ok(leadsTo(t), t);
  for (const t of ["We were at my sister's, look up at the sky", "For my sister that was a hard year", "I am looking for my keys, look here", "For sale signs are everywhere", ""]) assert.ok(!leadsTo(t), t);
});
