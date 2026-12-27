// Ten websites, two searches each way: the address of the search in the address bar, and the site's own search bar. Same tab, in Safari.
// Counts from the first press until the page of the results is there. Needs the installed helper; not while the user is at the Mac.
import { NativeExecutor } from "../../src/executor/native.js";
import { execFileSync } from "node:child_process";
import { searchHere } from "../../src/agent/live/own-search.js";
const q = encodeURIComponent, APP = "com.apple.Safari", x = new NativeExecutor({}, () => {}), nap = (ms) => new Promise((r) => setTimeout(r, ms));
const SITES = [
  ["YouTube", "https://www.youtube.com/", (s) => `https://www.youtube.com/results?search_query=${q(s)}`, ["piano lesson", "how to bake bread"]],
  ["Wikipedia", "https://en.wikipedia.org/wiki/Main_Page", (s) => `https://en.wikipedia.org/w/index.php?search=${q(s)}`, ["Lake Geneva", "lighthouse"]],
  ["GitHub", "https://github.com/topics", (s) => `https://github.com/search?q=${q(s)}&type=repositories`, ["weather app", "chess engine"]],
  ["Reddit", "https://www.reddit.com/r/popular/", (s) => `https://www.reddit.com/search/?q=${q(s)}`, ["sourdough", "bicycle repair"]],
  ["eBay", "https://www.ebay.com/", (s) => `https://www.ebay.com/sch/i.html?_nkw=${q(s)}`, ["film camera", "desk lamp"]],
  ["IMDb", "https://www.imdb.com/", (s) => `https://www.imdb.com/find/?q=${q(s)}`, ["Amélie", "Casablanca"]],
  ["Internet Archive", "https://archive.org/", (s) => `https://archive.org/search?query=${q(s)}`, ["old maps", "jazz records"]],
  ["OpenStreetMap", "https://www.openstreetmap.org/", (s) => `https://www.openstreetmap.org/search?query=${q(s)}`, ["Annecy", "Porto"]],
  ["Project Gutenberg", "https://www.gutenberg.org/", (s) => `https://www.gutenberg.org/ebooks/search/?query=${q(s)}`, ["Jules Verne", "Jane Austen"]],
  ["DuckDuckGo", "https://duckduckgo.com/", (s) => `https://duckduckgo.com/?q=${q(s)}`, ["tide times", "moon phases"]],
];
const page = () => x.page(APP).catch(() => ({}));
/** The page of the results: another address than before, with the words in it or in the title, and loaded. */
async function results(was, words, ms = 9000) {
  const first = words.split(" ")[0].toLowerCase();
  for (const end = Date.now() + ms; Date.now() < end; await nap(40)) { const p = await page(); if (p.url && p.url !== was && p.loaded !== false && `${decodeURIComponent(p.url)} ${p.title}`.toLowerCase().includes(first)) return true; }
  return false;
}
const start = async (url) => { await x.go(APP, url, { newTab: false }); for (let i = 0; i < 160; i++) { const p = await page(); if (p.loaded && p.url?.includes(new URL(url).host.replace("www.", ""))) break; await nap(50); } await nap(700); };
const only = process.argv.slice(2);
execFileSync("osascript", ["-e", 'tell application "Safari" to make new document with properties {URL:"https://example.com/"}', "-e", 'tell application "Safari" to activate']); await nap(1800); // a window of its own: the user's tabs stay out of it
for (const [name, home, search, [one, two]] of SITES.filter(([n]) => !only.length || only.includes(n))) {
  const row = { name };
  for (const [way, words] of [["address", one], ["own bar", two]]) {
    await start(home);
    const was = (await page()).url, t = Date.now(); let pressed = null, ok = false;
    try { if (way === "address") { await x.go(APP, search(words), { newTab: false }); pressed = Date.now() - t; } else { const did = await searchHere(x, APP, words); pressed = did ? Date.now() - t : null; } ok = pressed !== null && await results(was, words); } catch (e) { row.error = e.message.slice(0, 90); }
    row[way] = ok ? `${pressed} ms of pressing, results after ${Date.now() - t} ms` : pressed === null ? "no search bar found" : "no results page";
  }
  console.log(JSON.stringify(row));
}
await x.key(APP, "cmd+w"); process.exit();
