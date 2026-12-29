// Pages that never arrive (82 of 348 searches, 28 and 29 Dec 2026): one that hangs, one whose text never stands still, one that asks for a consent, one
// without a text. In a pretended Safari with a clock of its own, in which scripts that run beside each other take their time beside each other.
import { test } from "node:test";
import assert from "node:assert/strict";
const { One, PageOne, readPages, sourceWords } = await import("../src/agent/look-up/pages.js");
const { addressOf } = await import("../src/agent/native-tools/look-up.js");

/** Time goes on only when nobody has anything left to do. */
class Clock {
  t = 0; waits = [];
  now = () => this.t;
  sleep = (ms) => new Promise((go) => { this.waits.push({ at: this.t + ms, go }); });
  async run(job) {
    let over = false; const end = job.finally(() => { over = true; }); end.catch(() => {});
    for (;;) {
      await new Promise((r) => setImmediate(r));
      if (over) return end;
      this.waits.sort((a, b) => a.at - b.at);
      const next = this.waits.shift();
      if (!next) throw new Error("everybody waits for nothing");
      this.t = Math.max(this.t, next.at); next.go();
    }
  }
}
/** `pages`: address → { text(ms since it was opened), takes: ms until Safari gives the text, url, source }. */
class Slow {
  constructor(pages) { this.pages = pages; this.clock = new Clock(); this.tabs = [{ url: "https://user.example/", at: -9e9 }]; this.log = []; }
  page(i) { const tab = this.tabs[i - 1]; return { tab, ...this.pages[tab.url] }; }
  script = async (s, { timeout = 5000 } = {}) => {
    const { now, sleep } = this.clock, end = now() + timeout, spend = async (ms) => { if (now() + ms > end) { await sleep(end - now()); throw new Error("osascript timed out"); } await sleep(ms); };
    await spend(40);
    if (/set all to|set more to/.test(s)) { const first = this.tabs.length + 1; for (const [, url] of s.split(/set (?:all|more) to \{/)[1].split("}\n")[0].matchAll(/"([^"]*)"/g)) this.tabs.push({ url, at: now() }); return /set all to/.test(s) ? `7,${first},0` : String(first); }
    if (/close/.test(s)) { const m = /tabs (\d+) thru (\d+)/.exec(s); if (m) { this.tabs.splice(m[1] - 1, m[2] - m[1] + 1); return "yes"; } return "0"; }
    const source = /source of tab/.test(s), limit = Number(/with timeout of (\d+)/.exec(s)[1]) * 1000; let out = "";
    for (const [, i] of s.matchAll(source ? /source of tab (\d+)/g : /set t to tab (\d+)/g)) {
      const p = this.page(i), takes = source ? 20 : p.takes ?? 20;
      if (!source) { const head = `${p.url ?? p.tab.url}\u0002A page`; if (s.indexOf("(name of t)") < s.indexOf("text of t\n")) out += head; if (takes <= limit) out += (out.endsWith(head) ? "" : head) + "\u0002"; }
      await spend(Math.min(takes, limit));
      if (takes <= limit) out += source ? p.source ?? "" : p.text?.(now() - p.tab.at) ?? "";
      out += "\u0001";
    }
    return out;
  };
  async read(all, o = {}) { await this.clock.run(readPages(all, { script: this.script, now: this.clock.now, pause: this.clock.sleep, log: (l) => this.log.push(l), paper: async () => "", ...o })); return this.clock.t; }
}
const FACTS = ["length", "year opened"], search = (name, facts = FACTS) => new One(name, facts, addressOf(name, facts));
const tunnel = (name) => `${name}\nLength: 57.09 km\nYear opened: 1 June 2016\n${"More words about it stand here. ".repeat(40)}`, after = (ms, text) => (t) => (t < ms ? "" : text);

test("a search that hangs does not hold up the other three", async () => {
  const all = ["Gotthard Tunnel", "Seikan Tunnel", "Lotschberg Tunnel", "Channel Tunnel"].map((n) => search(n));
  const s = new Slow(Object.fromEntries(all.map((o, i) => [o.url, { text: after(1500, tunnel(o.name)), takes: i === 0 ? 1e9 : 20 }]))); await s.read(all);
  for (const o of all.slice(1)) { assert.match(o.found[0], /57\.09/); assert.ok(o.over < 2800, `${o.name}: ${o.over} ms`); }
  assert.match(s.log.at(-1), /Gotthard Tunnel 0\.0-never \(hangs\)/); assert.equal(s.tabs.length, 1);
});
test("a page whose text takes Safari two seconds is read, by itself, with more time", async () => {
  const o = search("Gotthard Tunnel"), s = new Slow({ [o.url]: { text: after(500, tunnel(o.name)), takes: 2000 } }), ms = await s.read([o]);
  assert.match(o.found[1] ?? "", /2016/); assert.ok(ms < 7000, `${ms} ms`);
});
test("twelve pages of which most hang: those that stand are read all the same", async () => {
  const urls = Array.from({ length: 8 }, (_, i) => `https://place${i}.example/`), all = urls.map((u) => new PageOne(u, ["adult price"]));
  const s = new Slow(Object.fromEntries(urls.map((u, i) => [u, { text: after(300, `Adult price: £${i + 10}\n${"Words. ".repeat(200)}`), takes: i < 7 ? 1e9 : 20 }]))); await s.read(all);
  assert.match(all[7].found[0] ?? "", /£17/);
});
test("a text that ticks and says nothing new is over soon, with what it says", async () => {
  const o = search("Gotthard Tunnel", ["length", "colour of the doors"]), s = new Slow({ [o.url]: { text: (t) => (t < 800 ? "" : `${tunnel(o.name)}\nIt is ${t} now`) } }), ms = await s.read([o]);
  assert.match(o.found[0], /57\.09/); assert.ok(o.done); assert.ok(ms < 4500, `${ms} ms`);
});
test("a text that still grows is waited for: no fact is lost", async () => {
  const o = search("Gotthard Tunnel"), s = new Slow({ [o.url]: { text: (t) => `Gotthard Tunnel\nLength: 57.09 km\n${`Line ${t} of it, and more of it.\n`.repeat(1 + Math.floor(t / 100))}${t > 3500 ? "Year opened: 1 June 2016" : ""}` } });
  await s.read([o]); assert.match(o.found[1] ?? "", /2016/);
});
test("a search that asks for a consent first is given up at once, and the log says so", async () => {
  const o = search("Oslo", ["sunset time"]), s = new Slow({ [o.url]: { url: "https://consent.google.com/m?continue=x", text: () => "Before you continue. ".repeat(80) } }), ms = await s.read([o]);
  assert.ok(ms < 3500, `${ms} ms`); assert.equal(o.text, ""); assert.match(s.log.at(-1), /is at consent\.google\.com/);
});
test("a page of which Safari gives no text is read from its source; without one a lone search is given up before five seconds", async () => {
  const html = `<html><head><title>x</title></head><script>var length = "Length: 1 km"</script><body><h1>Gotthard Tunnel</h1><p>Length: 57.09&nbsp;km</p><p>Year opened: 1 June 2016</p>${"<p>More words about it stand here.</p>".repeat(40)}</body></html>`;
  assert.doesNotMatch(sourceWords(html), /1 km"|<|var/);
  const o = search("Gotthard Tunnel"), s = new Slow({ [o.url]: { text: () => "", source: html } }), ms = await s.read([o]);
  assert.match(o.found[0] ?? "", /57\.09 km/); assert.ok(ms < 4000, `${ms} ms`);
  const p = search("Oslo", ["sunset time"]), t = new Slow({ [p.url]: { text: () => "" } }), late = await t.read([p]);
  assert.ok(late < 5200, `${late} ms`); assert.match(t.log.at(-1), /never \(has no text\)/);
});
