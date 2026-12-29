// One tab for one site (src/agent/one-tab.js): the number of tabs does not go up from game to game.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Opened } from "../src/agent/opened.js";
import { tabFor } from "../src/agent/same-tab.js";

/** A Safari of one window. `rows`: [title, url, whose], the last one in front. */
function safari(rows) {
  const s = { tabs: rows.map(([title, url], i) => ({ key: `k${i}`, title, url, window: 1, app: "Safari", bundle: "com.apple.Safari", active: i === rows.length - 1 })), closed: [] };
  const op = async (name, a) => { if (name === "close_these") { s.closed.push(...a.tabs); s.tabs = s.tabs.filter((t) => !a.tabs.includes(t.key)); return { said: {} }; } return { windows: [{ id: 1, app: "Safari", bundle: "com.apple.Safari", seen: true }], tabs: s.tabs, apps: [] }; };
  const book = new Opened({ op, wait: async () => {} });
  const front = () => s.tabs.find((t) => t.active);
  const x = { opened: book, page: async () => ({ url: front().url, title: front().title }), draft: async () => null, ax: async () => s.tabs.map((t, i) => `${i + 1} tab ${t.title}`).join("\n"), click: async (_, n) => { s.tabs.forEach((t, i) => { t.active = i === n - 1; }); } };
  rows.forEach(([, url, words], i) => { if (words) { book.made({ tab: `k${i}`, in: 1 }, url); book.mine.at(-1).words = words; } });
  s.go = (url, words) => tabFor(x, "Safari", url, { words }).then((how) => { if (how === "new") { s.tabs.forEach((t) => { t.active = false; }); s.tabs.push({ key: `n${s.tabs.length}${Math.random()}`, title: `${url} GeoGuessr`, url, window: 1, app: "Safari", bundle: "com.apple.Safari", active: true }); book.made({ tab: s.tabs.at(-1).key, in: 1 }, url); book.mine.at(-1).words = words; } else Object.assign(front(), { url, title: `${url} GeoGuessr` }); return how; });
  return s;
}
const geo = (n) => `https://www.geoguessr.com/maps/m${n}`, wiki = (s) => `https://en.wikipedia.org/wiki/${s}`;

test("ten games on ten maps, with other pages in between: the tabs do not get more", async () => {
  const s = safari([["Mail", "https://mail.google.com/mail", null]]);
  await s.go(geo(0), "play map 0"); const tabs = s.tabs.length;
  for (let i = 1; i < 10; i++) { if (i % 3 === 0) s.tabs.forEach((t, k) => { t.active = k === 0; }); assert.equal(await s.go(geo(i), `play map ${i}`), "same", `map ${i}`); assert.equal(s.tabs.length, tabs); }
  assert.equal(s.tabs[0].url, "https://mail.google.com/mail", "the user's page is untouched");
});

test("Jarvis's extra GeoGuessr tabs go; the user's and a match stay", async () => {
  const s = safari([["World - GeoGuessr", geo(1), "a"], ["Europe - GeoGuessr", geo(2), null], ["Duels - GeoGuessr", "https://www.geoguessr.com/duels/x", "b"], ["France - GeoGuessr", geo(3), "c"], ["Mail", "https://mail.google.com/mail", null]]);
  assert.equal(await s.go(geo(4), "play another map"), "same");
  assert.equal(s.closed.length, 1); assert.deepEqual(s.tabs.map((t) => t.title.split(" ")[0]).filter((t) => /Europe|Duels|Mail/.test(t)), ["Europe", "Duels", "Mail"]); assert.equal(s.tabs.length, 4);
});

test("a later request takes the earlier page's tab; two pages of one request stay two", async () => {
  const later = safari([["Otter - Wikipedia", wiki("Otter"), "open the page about otters"], ["Mail", "https://mail.google.com/mail", null]]);
  assert.equal(await later.go(wiki("Tide"), "now show me the page about tides"), "same"); assert.equal(later.tabs.length, 2);
  const both = safari([["Otter - Wikipedia", wiki("Otter"), "open the page about otters and"]]);
  assert.equal(await both.go(wiki("Tide"), "open the page about otters and the one about tides"), "new");
  const theirs = safari([["Otter - Wikipedia", wiki("Otter"), null]]);
  assert.equal(await theirs.go(wiki("Tide"), "show me the page about tides"), "new");
});

test("a game Jarvis started itself gives its tab away, though the user has one of the same name", async () => {
  process.env.OPENSKYDIVE_LOG_DIR = mkdtempSync(join(tmpdir(), "own-"));
  const { startedGame } = await import("../src/agent/geoguessr/own-games.js"), game = (n) => `https://www.geoguessr.com/game/abcdefgh${n}`;
  const s = safari([["World - Game - GeoGuessr", game(1), null], ["World - Game - GeoGuessr", game(2), null]]);
  assert.equal(await s.go(geo(5), "play France"), "new", "nobody knows whose it is");
  const t = safari([["World - Game - GeoGuessr", game(1), null], ["World - Game - GeoGuessr", game(2), null]]);
  startedGame(game(2)); assert.equal(await t.go(geo(5), "play France"), "same"); assert.equal(t.closed.length, 0, "the user's stays");
});
