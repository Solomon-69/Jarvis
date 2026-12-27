// Bringing a talk into Google Slides (src/slides/google.js), against a make-believe page that answers as the real one did on 27 December 2026.
import test from "node:test";
import assert from "node:assert/strict";
import { changeGoogle, intoGoogle, meant } from "../src/slides/google.js";
import { plan } from "../src/slides/plan.js";
import { Page } from "../src/slides/draw.js";
import { LOOKS } from "../src/slides/looks.js";

const NOTE = "always use the personal account named Sam Hill (the samhill one)";
/** `accounts`: [name, address]; `slides`: the slides of the presentation that is there already; `file`: the slides of the file. */
function google({ accounts = [["Z", "zoe@x.example"], ["Sam Hill", "samhill@x.example"]], slides = null, file = ["a", "b", "c"], login = false, welcome = false, lost = 0 } = {}) {
  const s = { url: "https://news.example/", title: "News", view: "", slides: slides && [...slides], at: 0, ticks: new Set(), marked: [], menu: "", log: [], stale: false };
  const edit = () => `https://docs.google.com/presentation/d/PRES/edit#slide=id.${s.shown}`;
  const show = () => { s.shown = s.slides[s.at]; };
  const x = {
    async go(_a, url) {
      s.log.push(`go ${url}`); s.menu = "";
      const u = /\/u\/(\d+)\/(create)?$/.exec(url);
      if (login || (u && !accounts[u[1]])) { s.url = "https://accounts.google.com/signin"; return; }
      if (u) s.account = Number(u[1]);
      if (u?.[2]) { s.slides = ["p"]; s.at = 0; s.title = "Untitled presentation"; show(); s.view = "edit"; } else if (/\/d\//.test(url)) { s.view = "edit"; s.at = 0; show(); } else { s.view = "home"; s.url = url; }
    },
    async page() { return { url: s.view === "edit" ? edit() : s.url, title: s.title, loaded: true }; },
    async ax() {
      if (s.view === "home") return `1 button Google Account: ${accounts[s.account][0]} (${accounts[s.account][1]})`;
      if (welcome) return "275 html content\n276 web dialog Getting started\n291 button Blank slide\n292 button Close";
      const l = ["19 text field Rename, Value: x", "32 menu item File", "37 menu item Slide"];
      if (s.menu === "File") l.push("251 menu item Import slides");
      if (s.menu === "Slide") l.push("260 menu item Delete slide e");
      if (/^dialog/.test(s.menu)) l.push("310 web dialog Import slides", "324 tab (selected) Recent, Value: 1", "325 tab Upload, Value: 0");
      if (s.menu === "dialog upload") l.push("344 button Browse");
      if (s.menu === "panel") l.push("500 button Upload, ID: OKButton");
      if (s.menu === "dialog choice") l.push(s.ticks.size ? `372 text Value: ${s.ticks.size} out of ${file.length} slides selected` : `373 button 0 out of ${file.length} slides selected`, ...file.map((_, i) => `${400 + i} checkbox Slide ${i + 1}, Value: ${s.ticks.has(i) ? 1 : 0}`), `397 button${s.ticks.size ? "" : " (disabled)"} Import slides`);
      return l.map((t, i) => `${"\t".repeat(i % 3)}${t}`).join("\n");
    },
    async click(_a, n) {
      s.log.push(`click ${n}`);
      if (n === 292) { welcome = false; return; }
      if (n === 32) s.menu = "File"; else if (n === 37) s.menu = "Slide"; else if (n === 251) s.menu = "dialog"; else if (n === 325) s.menu = "dialog upload"; else if (n === 344) s.menu = lost-- > 0 ? s.menu : "panel";
      else if (n === 373) file.forEach((_, i) => s.ticks.add(i)); else if (n >= 400 && n < 400 + file.length) s.ticks.add(n - 400);
      else if (n === 397) { s.slides.splice(s.at + 1, 0, ...[...s.ticks].sort((a, b) => a - b).map((i) => file[i])); s.ticks.clear(); s.menu = ""; }
      else if (n === 260) { const gone = s.marked.length ? s.marked : [s.at]; s.slides = s.slides.filter((_, i) => !gone.includes(i)); s.at = Math.min(gone[0], s.slides.length - 1); s.marked = []; s.menu = ""; } // the address keeps the slide that went
    },
    async key(_a, k) {
      if (k === "home" || k === "end") { const to = k === "home" ? 0 : s.slides.length - 1; if (to !== s.at) { s.at = to; show(); } s.marked = [to]; }
      if (k === "down" && s.at < s.slides.length - 1) { s.at++; s.marked = [s.at]; show(); }
      if (k === "shift+down") { const to = s.marked.at(-1) + 1; s.marked.push(to); s.shown = s.slides[to]; }
      if (k === "Return" && s.typed) s.title = `${s.typed} - Google Slides`;
    },
    async type(_a, t) { s.typed = t; },
  };
  const opts = { sleep: async () => {}, pick: async () => { assert.equal(s.menu, "panel"); s.menu = "dialog choice"; } };
  return { s, engine: { x }, opts };
}

test("a new presentation: the right account, all slides, no empty one, its name", async () => {
  const g = google(), r = await intoGoogle(g.engine, "Safari", "/t.pptx", "Jarvis Test Tea", { ...g.opts, note: NOTE });
  assert.deepEqual(g.s.slides, ["a", "b", "c"]);
  assert.equal(g.s.account, 1);
  assert.equal(r.slides, 3);
  assert.equal(r.url, "https://docs.google.com/presentation/d/PRES/edit");
  assert.match(g.s.title, /^Jarvis Test Tea/);
});

test("a welcome box over the new presentation is closed first", async () => {
  const g = google({ welcome: true });
  await intoGoogle(g.engine, "Safari", "/t.pptx", "Tea", { ...g.opts, note: NOTE });
  assert.deepEqual(g.s.slides, ["a", "b", "c"]);
});

test("a press on Browse that comes too early is made again", async () => {
  const g = google({ lost: 1 }), t0 = Date.now, clock = { at: 0 };
  Date.now = () => (clock.at += 100);
  try { await intoGoogle(g.engine, "Safari", "/t.pptx", "Tea", { ...g.opts, note: "" }); } finally { Date.now = t0; }
  assert.deepEqual(g.s.slides, ["a", "b", "c"]);
});

test("a try that was interrupted goes on in its own empty presentation, and makes no second one", async () => {
  const g = google(), stop = new AbortController();
  let empty = null;
  await assert.rejects(intoGoogle(g.engine, "Safari", "/t.pptx", "Tea", { ...g.opts, note: "", signal: stop.signal, made: (u) => { empty = u; stop.abort(); } }), /^Error: stopped/);
  const before = g.s.log.filter((l) => l.startsWith("go")).length;
  await intoGoogle(g.engine, "Safari", "/t.pptx", "Tea", { ...g.opts, note: "", empty });
  assert.equal(g.s.log.filter((l) => l.startsWith("go")).length, before, "no new page");
  assert.deepEqual(g.s.slides, ["a", "b", "c"]);
});

test("no account is meant: the first one; no account signed in: said, nothing made", async () => {
  const g = google();
  await intoGoogle(g.engine, "Safari", "/t.pptx", "Tea", { ...g.opts, note: "" });
  assert.equal(g.s.account, 0);
  const out = google({ login: true });
  await assert.rejects(intoGoogle(out.engine, "Safari", "/t.pptx", "Tea", { ...out.opts, note: "" }), (e) => e.login === true);
});

test("which account is meant: its address before its name", () => {
  assert.equal(meant("Sam Hill", "samhill@x.example", NOTE), 2);
  assert.equal(meant("Sam HILL", "sam.hill@school.example", NOTE), 1);
  assert.equal(meant("Z", "zoe@x.example", NOTE), 0);
});

test("the plan of changes keeps every slide that stays the same", () => {
  const p = (a, b) => plan([...a], [...b]);
  assert.deepEqual(p("abcd", "abcd"), []);
  assert.deepEqual(p("abcd", "abXd"), [{ after: 3, drop: 1, take: [3] }]);
  assert.deepEqual(p("abcd", "abd"), [{ after: 3, drop: 1, take: [] }]);
  assert.deepEqual(p("abcd", "Xabcd"), [{ after: 1, drop: 1, take: [1, 2] }]);
});

for (const [was, now] of ["abcd→abXd", "abcd→abd", "abcd→abXcd", "abcd→Xabcd", "abcd→Xbcd", "abcd→bcd", "abcd→WXYZ", "abcdef→aXcdYf", "abcdef→aYf", "ab→abXY", "abc→X"].map((t) => t.split("→"))) {
  test(`a presentation that is there: ${was} becomes ${now}, slide by slide`, async () => {
    const g = google({ slides: was, file: [...now] });
    await changeGoogle(g.engine, "Safari", "https://docs.google.com/presentation/d/PRES/edit", "/t.pptx", [...was], [...now], g.opts);
    assert.equal(g.s.slides.join(""), now);
  });
}

test("the page does not answer as it should: it ends with words, and no slide is lost", async () => {
  const g = google({ slides: "abcd", file: [..."abXd"] });
  const ax = g.engine.x.ax, t0 = Date.now, clock = { at: 0 };
  g.engine.x.ax = async () => (await ax()).replace(/^.*Import slides.*$/gm, "");
  Date.now = () => (clock.at += 400);
  try { await assert.rejects(changeGoogle(g.engine, "Safari", "https://docs.google.com/presentation/d/PRES/edit", "/t.pptx", [..."abcd"], [..."abXd"], g.opts), /did not show Import slides/); } finally { Date.now = t0; }
  assert.equal(g.s.slides.join(""), "abcd");
});

test("a page's mark does not hang on its number", () => {
  const look = Object.values(LOOKS)[0], make = (n, words = "Tea") => { const p = new Page(look); p.text(words, 0, 0, 100, 20); p.text(String(n), 0, 0, 100, 20, { name: "Page number" }); return p; };
  assert.equal(make(3).mark(), make(4).mark());
  assert.notEqual(make(3).mark(), make(3, "Coffee").mark());
  assert.match(make(3).toXml(), /<a:fld [^>]*type="slidenum">.*<a:t>3<\/a:t><\/a:fld>/s);
});
