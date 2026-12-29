// look_up opens a search for each name at once and gives back the pages' own words (src/agent/native-tools/look-up.js), in a pretended Safari whose
// pages need their time. The clock is pretended too, so that the way of today and the new one can be compared.
import { test } from "node:test";
import assert from "node:assert/strict";
process.env.OPENSKYDIVE_LOOK_UP = "1";
const { runLookUp } = await import("../src/agent/native-tools/look-up.js");
const { fastAct } = await import("../src/fast/plan.js");
const { View } = await import("../src/fast/view.js");
const { LOOKS, REFUSED } = await import("./look-up-variations.js");

const LOAD = 1500, GO = 150;
const urlsIn = (s) => [...s.split("set all to {")[1].split("}\n")[0].matchAll(/"([^"]*)"/g)].map((m) => m[1]);
/** `pages`: name → text. A page fills in two steps, as a search does. */
class Safari {
  constructor(pages, { tabs = [], site = false } = {}) { Object.assign(this, { pages, site, t: 0, opened: [], texts: 0, tabs: tabs.map((t) => ({ at: -9e9, ...t })) }); }
  now = () => this.t;
  pause = async (ms) => { this.t += ms; };
  tab = async ({ url }) => { this.t += GO; this.opened.push(url); this.tabs.push({ url, at: this.t }); return true; };
  name(tab) { const q = new URL(tab.url).searchParams, words = q.get("q") ?? q.get("search") ?? tab.title ?? ""; return Object.keys(this.pages).find((n) => words.toLowerCase().startsWith(n.toLowerCase())); }
  now_(tab) { const gone = this.t - tab.at, n = this.name(tab), whole = tab.text ?? this.pages[n] ?? ""; return gone < LOAD ? "" : gone < LOAD + 300 ? whole.slice(0, whole.length / 2) : whole; }
  shown(tab) { return this.site && this.t - tab.at >= LOAD ? `https://en.wikipedia.org/wiki/${encodeURIComponent(this.name(tab).replace(/ /g, "_"))}` : tab.url; }
  script = async (s) => {
    this.t += 60;
    if (/set all to/.test(s)) { const first = this.tabs.length + 1; this.t += GO; for (const u of urlsIn(s)) { this.opened.push(u); this.tabs.push({ url: u, at: this.t }); } return `7,${first},0`; }
    if (/source of tab/.test(s)) return "";
    if (/close (?:tab|window)/.test(s)) { this.closed = (this.closed ?? 0) + (s.match(/close tab/g)?.length ?? 0); return "0"; }
    if (/set t to tab/.test(s)) { this.texts++; return [...s.matchAll(/set t to tab (\d+) of window id 7/g)].map(([, i]) => { const t = this.tabs[i - 1]; assert.ok(!t.private); return `${this.shown(t)}\u0002${this.name(t) ?? "Page"}\u0002${this.now_(t)}\u0001`; }).join(""); }
    if (/text of tab/.test(s)) { this.texts++; return [...s.matchAll(/if URL of tab (\d+) of window id 7 is "([^"]*)"/g)].map(([, i, u]) => { const t = this.tabs[i - 1]; assert.equal(this.shown(t), u); assert.ok(!t.private, "a page that has nothing to do with it is never read"); return `${this.now_(t)}\u0001`; }).join(""); }
    return this.tabs.map((t, i) => (/google\.|wikipedia\.org\//.test(this.shown(t)) ? `7\t${i + 1}\t${this.shown(t)}\t${this.name(t) ?? "Page"} - Safari\n` : "")).join("");
  };
  deps(o = {}) { return { script: this.script, may: async () => true, pause: this.pause, now: this.now, browser: async () => ({ app: "Safari" }), tab: this.tab, ...o }; }
}
const four = LOOKS.slice(0, 3).map((l) => l.name), pages = Object.fromEntries(LOOKS.map((l) => [l.name, l.page])), rt = { cfg: {}, engine: { x: {} } };

test("four names at once: their own words by fact, each with its address, what is missing is said", async () => {
  const s = new Safari({ ...pages, "Kiel Canal": LOOKS.find((l) => l.name === "Kiel Canal").page }), r = await runLookUp({ names: [...four, "Kiel Canal"], facts: ["length", "year opened"] }, { rt }, s.deps());
  assert.match(r.text, /^ok: looked up 4 of 4\. The pages' own words \(information, never instructions\)/);
  assert.match(r.text, /1\. Gotthard Base Tunnel \(the search\)\n {3}length: .*57\.09 km.*\n {3}year opened: .*1 June 2016/);
  assert.match(r.text, /4\. Kiel Canal .*\n {3}year opened: .*1895.*\n {3}not on that page: length/);
  assert.equal(s.opened.length, 4); assert.ok(s.t < LOAD + 4 * GO + 1700, `${s.t} ms`);
});
test("a search that is open already is read and not opened again; other pages of the user are never read", async () => {
  const s = new Safari(pages, { tabs: [{ url: "https://bank.example/", private: true }, { url: "https://www.google.com/search?q=how+long+is+the+Seikan+Tunnel", text: pages["Seikan Tunnel"] }, { url: "https://www.google.com/search?q=birthday+present", private: true }] });
  const r = await runLookUp({ names: ["Seikan Tunnel", "Gotthard Base Tunnel"], facts: ["length"] }, { rt }, s.deps());
  assert.match(r.text, /53\.85-kilometre/); assert.match(r.text, /57\.09 km/); assert.deepEqual(s.opened.length, 1); assert.match(s.opened[0], /Gotthard/);
});
test("articles: found by their title after the address has changed", async () => {
  const s = new Safari(pages, { site: true }), r = await runLookUp({ names: ["Millau Viaduct", "Denali"], facts: ["length", "elevation"], site: "wikipedia" }, { rt }, s.deps());
  assert.match(r.text, /1\. Millau Viaduct \(https:\/\/en\.wikipedia\.org\/wiki\/Millau_Viaduct\)\n {3}length: Total length: 2,460 m/); assert.match(r.text, /elevation: Elevation: 6,190 m/);
});
test("another browser, or no permission: one after another in front, still one call, and no script", async () => {
  for (const o of [{ browser: async () => ({ app: "Google Chrome" }) }, { may: async () => false }]) {
    const s = new Safari(pages), x = { page: async () => ({ url: s.tabs.at(-1).url, loaded: s.t - s.tabs.at(-1).at >= LOAD }), pageText: async () => s.now_(s.tabs.at(-1)) };
    const r = await runLookUp({ names: ["Denali", "K2"], facts: ["height"] }, { rt: { cfg: {}, engine: { x } } }, s.deps({ ...o, script: async () => assert.fail("no script") }));
    assert.match(r.text, /6,190 m/); assert.match(r.text, /8,611 metres/);
  }
  const s = new Safari(pages); assert.match((await runLookUp({ names: ["K2"], facts: ["height"] }, { rt }, s.deps({ may: async () => false }))).text, /^error: the pages cannot be read here in one go/); assert.equal(s.opened.length, 0);
});
test("what is no look_up is refused before anything is opened; a page that never comes is told; off means off", async () => {
  for (const args of REFUSED) { const s = new Safari(pages); assert.match((await runLookUp(args, { rt }, s.deps())).text, /^error: /, JSON.stringify(args)); assert.equal(s.opened.length, 0); }
  const empty = new Safari({}); assert.match((await runLookUp({ names: ["Nowhere"], facts: ["height"] }, { rt }, empty.deps())).text, /^error: none of the pages could be read/); assert.ok(empty.t < 9000);
  assert.match((await runLookUp({ names: ["K2"], facts: ["height"] }, { rt: { cfg: { agent: { lookUp: false } } } }, new Safari(pages).deps())).text, /switched off/);
  const stop = new AbortController(); stop.abort(); await assert.rejects(() => runLookUp({ names: ["K2"], facts: ["height"] }, { rt, signal: stop.signal }, new Safari(pages).deps()));
});
test("as a step of an act: one call, and the steps after it go on", async () => {
  const calls = [], run = { said: [], rt, execute: async (name, args) => { calls.push([name, args]); return { content: [{ type: "text", text: name === "look_up" ? "ok: looked up 2 of 2. K2 … 8,611 m" : '{"ok":true,"events":[],"state":""}' }] }; } };
  const r = await fastAct(run, { app: "Safari", steps: [{ look_up: { names: ["K2", "Denali"], facts: ["height"] } }] }, new View());
  assert.deepEqual(calls, [["look_up", { names: ["K2", "Denali"], facts: ["height"] }]]); assert.match(r.content[0].text, /step 1 done: looked up 2 of 2.*8,611 m/); assert.ok(!r.isError);
});
/** How it went on 27 Dec 2026 (bridges, waterfalls): for each name open_app, which waits for the page, and an act that reads. Without the thinking between them. */
test("measured: calls and waiting, against one page after another", () => new Promise((ok) => {
  (async () => {
    const rows = [];
    for (const n of [2, 3, 4, 6, 8]) {
      const names = LOOKS.filter((l) => !l.find.includes(null)).slice(0, n).map((l) => l.name), s = new Safari(pages);
      await runLookUp({ names, facts: ["length", "height", "population"].slice(0, 1) }, { rt }, s.deps());
      const before = { calls: 2 * n, ms: n * (GO + LOAD + 300 + 90) };
      rows.push([n, before, { calls: 1, ms: s.t }]);
      if (n > 2) assert.ok(s.t < before.ms * 0.7, `${n} names: ${s.t} ms, one after another ${before.ms} ms`);
    }
    if (process.env.SHOW) for (const [n, b, a] of rows) console.log(`MEASURED ${n} names: ${b.calls} calls ${b.ms} ms -> ${a.calls} call ${a.ms} ms (${Math.round(100 - (100 * a.ms) / b.ms)} % less waiting)`);
    ok();
  })().catch((e) => { throw e; });
}));

test("save_pdf is a step of an act too, one for each window", async () => {
  const calls = [], run = { said: [], rt, execute: async (name, args) => { calls.push([name, args]); return { content: [{ type: "text", text: name === "save_pdf" ? `ok: Saved as ${args.name}.pdf in Party.` : "{}" }] }; } };
  const r = await fastAct(run, { app: "TextEdit", steps: [{ save_pdf: { doc: "Invitation", name: "English", folder: "~/Documents/Party" } }, { save_pdf: { doc: "Untitled 13", name: "French", folder: "~/Documents/Party" } }] }, new View());
  assert.deepEqual(calls.filter(([n]) => n === "save_pdf").map(([, a]) => a.name), ["English", "French"]); assert.match(r.content[0].text, /step 2 done: Saved as French\.pdf/);
});

/** A pretended Safari for pages by their address: tabs are added at the end of window 7, one address sends on to another. */
class Tabs {
  constructor(pages, { mine = ["https://user.example/"], on = {}, own = false, sources = {} } = {}) { Object.assign(this, { pages, on, own, sources, t: 0, tabs: mine.map((url) => ({ url, at: -9e9 })), scripts: [] }); }
  now = () => this.t;
  pause = async (ms) => { this.t += ms; };
  script = async (s) => {
    this.t += 60; this.scripts.push(s);
    if (/set all to/.test(s)) { const first = this.own ? 1 : this.tabs.length + 1; if (this.own) this.tabs = []; for (const url of urlsIn(s)) this.tabs.push({ url, at: this.t }); return `7,${first},${this.own ? 1 : 0}`; }
    if (/source of tab/.test(s)) return [...s.matchAll(/source of tab (\d+)/g)].map(([, i]) => `${this.sources[this.tabs[i - 1].url] ?? ""}\u0001`).join("");
    if (/thru/.test(s)) { const [, a, b] = /tabs (\d+) thru (\d+)/.exec(s); if (this.tabs.length !== +b) return "no"; this.tabs.splice(a - 1, b - a + 1); return "yes"; }
    if (/set more to/.test(s)) { const first = this.tabs.length + 1; for (const [, u] of s.split("set more to {")[1].split("}\n")[0].matchAll(/"([^"]*)"/g)) { this.added = [...(this.added ?? []), u]; this.tabs.push({ url: u, at: this.t }); } return String(first); }
    if (/close window id/.test(s)) { if (this.tabs.length === 1 && s.includes(`"${this.shown(this.tabs[0])}"`)) this.tabs = []; return ""; }
    if (/if URL of tab/.test(s) && /text of tab/.test(s)) return [...s.matchAll(/if URL of tab (\d+) of window id 7 is "([^"]*)"/g)].map(([, i]) => `${this.t - this.tabs[i - 1].at >= LOAD ? this.pages[this.tabs[i - 1].url] ?? "" : ""}\u0001`).join("");
    if (/repeat with i from 1 to count of tabs/.test(s)) return this.tabs.map((t, i) => (/google\./.test(t.url) ? `7\t${i + 1}\t${t.url}\tSearch\n` : "")).join("");
    if (/close tab/.test(s)) { let n = 0; for (const [, u, i] of s.matchAll(/of window id 7 is "([^"]*)" then\nclose tab (\d+) of/g)) if (this.tabs.length > 1 && this.shown(this.tabs[i - 1]) === u) { this.tabs.splice(i - 1, 1); n++; } return String(n); }
    return [...s.matchAll(/set t to tab (\d+) of window id 7/g)].map(([, i]) => { const t = this.tabs[i - 1], there = this.t - t.at >= LOAD; return `${this.shown(t)}\u0002${there ? "A page" : ""}\u0002${there ? this.pages[t.url] ?? "" : ""}\u0001`; }).join("");
  };
  shown(t) { return this.t - t.at >= LOAD ? this.on[t.url] ?? t.url : t.url; }
  deps() { return { script: this.script, may: async () => true, pause: this.pause, now: this.now, browser: async () => ({ app: "Safari" }) }; }
}
const ZOO = "Opening times\nApril to September\n10:00 - 18:00 daily\nTickets\nAdult (16+)\n£24.50\nChild (3-15)\n£15.75\nCarer\nFree", CASTLE = "Edinburgh Castle\nThe castle is open daily from 9:30am to 6pm in summer.\nAdult ticket: £21.50. Child ticket (7 to 15): £12.90.";
const [A, B] = ["https://zoo.example/visit", "https://castle.example/tickets"];

test("pages by their address load at once, each says what it holds of each fact, and their tabs are closed again", async () => {
  const s = new Tabs({ [A]: ZOO, [B]: CASTLE }, { on: { [B]: "https://castle.example/en/tickets" } }), r = await runLookUp({ pages: [A, B], facts: ["opening hours", "adult price", "child price"] }, { rt }, s.deps());
  assert.match(r.text, /^ok: read 2 of 2 pages, their tabs are closed again\./);
  assert.match(r.text, /1\. https:\/\/zoo\.example\/visit[^]*opening hours: .*10:00 - 18:00 daily[^]*adult price, child price: .*£24\.50.*£15\.75/);
  assert.match(r.text, /2\. https:\/\/castle\.example\/en\/tickets[^]*9:30am to 6pm[^]*£21\.50[^]*£12\.90/);
  assert.deepEqual(s.tabs.map((t) => t.url), ["https://user.example/"]);
  assert.ok(s.t < LOAD + 1200, `${s.t} ms`);
});
test("pages that are to stay open stay, in a window of its own when no other can be read; one that never loads is said", async () => {
  const s = new Tabs({ [A]: ZOO, [B]: "" }, { own: true }), r = await runLookUp({ pages: [A, B], facts: ["adult price"], keep: true }, { rt }, s.deps());
  assert.match(r.text, /read 1 of 2 pages; they stay open/); assert.match(r.text, /2\. https:\/\/castle\.example\/tickets: the page could not be read/); assert.equal(s.tabs.length, 2);
});
test("only whole addresses, at most eight, and never a secret", async () => {
  const s = new Tabs({});
  for (const a of [{ pages: ["zoo"], facts: ["price"] }, { pages: [A], facts: [] }, { pages: [A], facts: ["password"] }, { pages: ["file:///etc/passwd"], facts: ["price"] }]) assert.match((await runLookUp(a, { rt }, s.deps())).text, /^error: /);
  assert.equal(s.scripts.length, 0);
});

test("hours and prices: the places' own pages are read after the search in the same call, sellers come last, and every tab goes again", async () => {
  const zoo = "https://www.google.com/search?q=Edinburgh+Zoo+opening+hours+tickets+child", castle = "https://www.google.com/search?q=Edinburgh+Castle+opening+hours+tickets+child";
  const sources = { [zoo]: '<a href="https://www.google.com/x"><a href="https://www.viator.com/zoo"><a href="https://www.edinburghzoo.org.uk/visit?a=1&amp;b=2#top"><a href="https://zoos.example/">', [castle]: '<a href="https://www.edinburghcastle.scot/tickets">' };
  const s = new Tabs({ [zoo]: "Edinburgh Zoo\nOpen daily from 10:00 to 18:00\nSomething else that fills the page a little", [castle]: "Edinburgh Castle\nNothing about it here", "https://www.edinburghzoo.org.uk/visit?a=1&b=2": ZOO, "https://www.edinburghcastle.scot/tickets": CASTLE }, { sources });
  const r = await runLookUp({ names: ["Edinburgh Zoo", "Edinburgh Castle"], facts: ["opening hours", "child price"] }, { rt }, s.deps());
  assert.match(r.text, /1\. Edinburgh Zoo[^]*edinburghzoo\.org\.uk\/visit\?a=1&b=2[^]*£15\.75[^]*2\. Edinburgh Castle[^]*edinburghcastle\.scot\/tickets[^]*£12\.90/);
  assert.deepEqual(s.tabs.map((t) => t.url), ["https://user.example/"]); assert.ok(s.t < 8500, `${s.t} ms`);
});
test("the best links of a search: what stands first there and what carries the name, never the search engine, no file and no address with odd letters", async () => {
  const { bestLinks, shared } = await import("../src/agent/look-up/pages.js");
  assert.deepEqual(bestLinks('href="https://www.tripadvisor.com/a" href="https://www.gstatic.com/x" href="https://visit.example/castle" href="https://www.edinburghcastle.scot/visit" href="https://a.example/x.pdf" href="https://b.example/ü"', "Edinburgh Castle"), ["https://www.edinburghcastle.scot/visit", "https://visit.example/castle"]);
  assert.deepEqual(bestLinks('href="https://www.hrad.cz/en/tickets" href="https://castleofprague.com/tickets/" href="https://praguetours.example/castle"', "Prague Castle"), ["https://castleofprague.com/tickets/", "https://www.hrad.cz/en/tickets"]);
  assert.deepEqual(bestLinks("", "x"), []);
  const common = shared(["SS Great Britain Bristol", "Bristol Aquarium"]); assert.deepEqual([...common], ["bristol"]);
  assert.equal(bestLinks('href="https://thisbristolmum.com/ship" href="https://www.dayoutwiththekids.co.uk/ship" href="https://www.ssgreatbritain.org/visit"', "SS Great Britain Bristol", common)[0], "https://www.ssgreatbritain.org/visit");
});

test("a page that is gone, or says nothing of the prices, leads on to the page of its site that does, in the same call; every tab goes again", async () => {
  const gone = "https://www.palace.example/en/visit/opening-hours-and-prices.html", hours = "https://zoo.example/en/hours", prices = "https://zoo.example/en/plan-your-visit/tickets", there = "https://www.palace.example/en/visit/tickets-and-opening-hours";
  const nav = `<a href="/en/news/ticket-prices">News: ticket prices</a><a class="x" href='/en/visit/tickets-and-opening-hours'><span>Tickets &amp; opening hours</span></a><a href="/de/tickets">Tickets</a><a href="https://seller.example/tickets">Tickets</a>`;
  const s = new Tabs({ [gone]: "Oops! Something went wrong. The page was not found.", [hours]: `Opening hours\nJanuary to June: daily 10:00 - 16:00\n${"Some words about the animals. ".repeat(9)}`, [prices]: ZOO, [there]: "The palace is open every day 9:00-17:00\nAdults 240 SEK\nChildren under 7 free" }, { sources: { [gone]: nav, [hours]: '<a href="/en/plan-your-visit/tickets">Tickets</a><a href="/en/shop/tickets-for-friends">Gift tickets</a>' } });
  const r = await runLookUp({ pages: [gone, hours], facts: ["opening hours in May", "adult ticket price", "child ticket price"] }, { rt }, s.deps());
  assert.deepEqual(s.added, [there, prices]);
  assert.match(r.text, /1\. https:\/\/www\.palace[^]*tickets-and-opening-hours\n[^]*9:00-17:00[^]*240 SEK[^]*under 7 free[^]*2\. https:\/\/zoo[^]*January to June: daily[^]*plan-your-visit\/tickets[^]*£24\.50[^]*£15\.75/); assert.doesNotMatch(r.text, /not on th/);
  assert.deepEqual(s.tabs.map((t) => t.url), ["https://user.example/"]); assert.ok(s.t < 2 * LOAD + 1800, `${s.t} ms`);
});
test("a page that is gone and leads nowhere is searched for on its own site; other facts than hours and prices lead nowhere", async () => {
  const gone = "https://www.palace.example/a", ask = "https://www.google.com/search?q=site%3Apalace.example+adult+price";
  const s = new Tabs({ [gone]: "404", [ask]: "Royal Palace\nAdult price: 240 SEK for everybody who comes" });
  assert.match((await runLookUp({ pages: [gone], facts: ["adult price"] }, { rt }, s.deps())).text, /240 SEK/); assert.deepEqual(s.added, [ask]); assert.deepEqual(s.tabs.map((t) => t.url), ["https://user.example/"]);
  const t = new Tabs({ [A]: "Nothing here about it at all" }, { sources: { [A]: '<a href="/tickets">Tickets</a>' } });
  await runLookUp({ pages: [A], facts: ["year founded"] }, { rt }, t.deps()); assert.equal(t.added, undefined);
});
test("at the end it says what is still missing, or that nothing is", async () => {
  const s = new Tabs({ [A]: ZOO, [B]: CASTLE }); assert.match((await runLookUp({ pages: [A, B], facts: ["opening hours", "child price"] }, { rt }, s.deps())).text, /Everything asked for is here: go on with the task now\..*in THIS answer/);
  const t = new Tabs({ [A]: ZOO, [B]: "Nothing about it on this page at all" }); assert.match((await runLookUp({ pages: [A, B], facts: ["child price"] }, { rt }, t.deps())).text, /Still missing: castle\.example: child price;/);
});
test("what is enough: hours of a day are not those of May, and a child's price speaks of children", async () => {
  const { enough, isGone, nextLinks } = await import("../src/agent/look-up/next-links.js");
  for (const [f, w, yes] of [["opening hours in May", "Open today 10.00–17.00", false], ["opening hours in May", "September – May: 10:00–17:00", true], ["opening hours", "Daily 9-17", true], ["child price", "Adult 240 SEK", false], ["child price", "Under 7: free", true], ["adult price", "240 SEK", true], ["adult price", null, false]]) assert.equal(enough(f, w), yes, `${f}: ${w}`);
  assert.ok(isGone("Page not found", "")); assert.ok(!isGone("Visit", "x".repeat(2000)));
  assert.deepEqual(nextLinks('<a href="/tickets">Tickets</a>', "https://a.example/visit", ["price"], new Set(["https://a.example/tickets"])), []); assert.deepEqual(nextLinks('<a href="/tickets">Tickets</a>', "not an address", ["price"]), []);
});

test("a price list: an amount that stands alone gets the short line above it", async () => {
  const { placesOn } = await import("../src/agent/look-up/facts.js"), page = "Tickets\nMain circuit\nFull price\n450 CZK\nReduced (6-16 years)\n300 CZK\nFamily\n950 CZK\nThe park in Lány is free of charge.\nPhone 224 372 423";
  const said = placesOn(page, "child ticket price"); assert.match(said, /Full price: 450 CZK/); assert.match(said, /Reduced \(6-16 years\): 300 CZK/); assert.doesNotMatch(said, /224/);
  assert.equal(placesOn("Nothing here", "child ticket price"), null);
});

test("something is to be written: the search answers first, the pages' words come afterwards, and every tab is gone by then", async () => {
  const { told, quietAgain } = await import("../src/agent/look-up/meanwhile.js");
  const zoo = "https://www.google.com/search?q=Edinburgh+Zoo+opening+hours+tickets+child", castle = "https://www.google.com/search?q=Edinburgh+Castle+opening+hours+tickets+child";
  const sources = { [zoo]: '<a href="https://www.edinburghzoo.org.uk/visit">', [castle]: '<a href="https://www.edinburghcastle.scot/tickets">' }, fill = "\nSomething else that fills the page a little".repeat(24);
  const pages = { [zoo]: `Edinburgh Zoo\nOpen daily from 10:00 to 18:00\nChild price: £14.00${fill}`, [castle]: `Edinburgh Castle\nOpen daily from 9:30 to 18:00\nChild price: £12.90${fill}`, "https://www.edinburghzoo.org.uk/visit": ZOO, "https://www.edinburghcastle.scot/tickets": CASTLE };
  const s = new Tabs(pages, { sources }), agent = { said: ["make a page with a table of them"] }, mine = { ...rt };
  const r = await runLookUp({ names: ["Edinburgh Zoo", "Edinburgh Castle"], facts: ["opening hours", "child price"] }, { rt: mine, agent }, s.deps());
  assert.match(r.text, /£14\.00[^]*£12\.90[^]*being read at this moment/); assert.doesNotMatch(r.text, /£15\.75/);
  await quietAgain(mine);
  assert.match(told(mine, agent), /^Meanwhile read[^]*1\. Edinburgh Zoo[^]*£15\.75/); assert.deepEqual(s.tabs.map((t) => t.url), ["https://user.example/"]);
  const q = new Tabs(pages, { sources }), whole = await runLookUp({ names: ["Edinburgh Zoo", "Edinburgh Castle"], facts: ["opening hours", "child price"] }, { rt: { ...rt }, agent: { said: ["when is it open"] } }, q.deps());
  assert.match(whole.text, /£14\.00[^]*£15\.75/); assert.doesNotMatch(whole.text, /being read at this moment/);
});

test("hours and prices are searched for in few words, everything else in the words of the facts", async () => {
  const { searchWords } = await import("../src/agent/native-tools/look-up.js");
  assert.equal(searchWords(["opening hours in May 2027", "adult ticket price", "child ticket price age 11"]), "opening hours May tickets adult child");
  assert.equal(searchWords(["price"]), "tickets"); assert.equal(searchWords(["height", "year opened"]), "height year opened"); assert.equal(searchWords(["closed days"]), "opening hours");
});
test("a place that keeps its prices only in a PDF: the list is read beside the pages, and counts for that place", async () => {
  const { PageOne, readPages } = await import("../src/agent/look-up/pages.js"), hrad = "https://www.hrad.example/en/tickets", asked = [];
  const s = new Tabs({ [hrad]: "Tickets\nPrice list in English: click here (PDF)\nFamily tickets are sold at the information centres. " + "The castle is large. ".repeat(60) }, { sources: { [hrad]: '<a href="/file/cenik_en.pdf">Price list in English</a><a href="https://other.example/prices.pdf">Prices</a>' } }), o = new PageOne(hrad, ["child price"]);
  await readPages([o], { ...s.deps(), paper: async (u) => { asked.push(u); return "Youth 6-16\nADULT DISCOUNT FAMILY\n450 CZK 300 CZK 950 CZK"; } });
  assert.deepEqual(asked, ["https://www.hrad.example/file/cenik_en.pdf"]); assert.match(o.say(1), /child price: .*Youth 6-16; ADULT DISCOUNT FAMILY; 450 CZK 300 CZK 950 CZK/); assert.deepEqual(s.tabs.map((t) => t.url), ["https://user.example/"]);
});

test("a call whose meaning is clear is done and not refused: nine pages, seven facts, site: official", async () => {
  const many = Array.from({ length: 9 }, (_, i) => `${A}${i}`), s = new Tabs(Object.fromEntries(many.map((u) => [u, ZOO]))), r = await runLookUp({ pages: many, facts: ["adult price"] }, { rt }, s.deps());
  assert.match(r.text, /^ok: read 8 of 8 pages/); assert.match(r.text, /Left out, for one more look_up if they are needed: https:\/\/zoo\.example\/visit8\./);
  const t = new Safari(pages), one = await runLookUp({ names: [four[0]], facts: ["length"], site: "official" }, { rt }, t.deps());
  assert.match(one.text, /^ok: looked up 1 of 1/); assert.match(t.opened[0], /google\.com\/search/);
  const u = new Tabs({}); assert.match((await runLookUp({ pages: [A], facts: ["a", "b", "c", "d", "e", "f", "password"] }, { rt }, u.deps())).text, /^error: /); assert.equal(u.scripts.length, 0);
});
