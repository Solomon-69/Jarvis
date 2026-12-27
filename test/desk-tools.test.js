// The PDF and the two windows on a pretended desktop: found by their names, done with the app's own command, read back, and left alone when unclear.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.OPENSKYDIVE_DESK = "1";
const { runTwoWindows } = await import("../src/agent/native-tools/two-windows.js");
const { runSavePdf } = await import("../src/agent/native-tools/save-pdf.js");
const { forgetSubject, setSubject } = await import("../src/agent/subject.js");
const { deskPlan } = await import("../src/agent/desk/plan.js");
const { rulesOf, withRules } = await import("../src/rules/index.js");
const { rememberWritten } = await import("../src/rules/own-files.js");
const withWords = (said, job) => withRules(rulesOf([said]), job);

const ID = { TextEdit: "com.apple.TextEdit", Pages: "com.apple.iWork.Pages", Safari: "com.apple.Safari", Finder: "com.apple.finder", Notes: "com.apple.Notes", Numbers: "com.apple.Numbers", Claude: "com.anthropic.claude" };
/** `windows`: front first, [app, title, left?]. `old`: a helper from before, which knows no single window. */
class Desk {
  constructor(windows, { old = false, home = null, asks = false, url = "https://bread.example/recipe" } = {}) {
    Object.assign(this, { old, home, asks, url, moves: 0, ops: 0, menus: [], box: null, panel: null, written: [] });
    this.list = windows.map(([app, title, left = 0], i) => ({ id: 100 + i, app, title, bundle: ID[app], x: left, y: 33, width: 735, height: 800, seen: true }));
    this.executor = { op: (n, a = {}) => this.op(n, a) };
    this.engine = { x: { op: (...a) => this.op(...a), page: async () => ({ url: this.url }), menu: async (app, path) => this.menu(app, path), ax: async () => this.tree(), click: async (_, n) => this.click(n), key: async (_, k) => this.key(k) }, typeText: async (_, t) => this.type(t) };
    this.cfg = {};
  }
  toFront(app) { this.list = [...this.list.filter((w) => w.app === app), ...this.list.filter((w) => w.app !== app)]; }
  /** In front of its own app's windows only, as on a Mac. */
  raise(w) { const i = this.list.findIndex((o) => o.app === w.app); this.list = [...this.list.slice(0, i), w, ...this.list.slice(i).filter((o) => o !== w)]; }
  of(app) { return this.list.find((w) => w.bundle === app || w.app === app); }
  async op(name, a) {
    this.ops++;
    if (name === "opened") return { windows: [...this.list].sort((p, q) => p.id - q.id), tabs: [], asked: [], apps: [...new Set(this.list.map((w) => w.app))].map((n) => ({ name: n, id: ID[n] })), front: this.list[0].bundle };
    if (name === "windows") return { windows: this.list.map((w) => ({ app: w.app, title: w.title, frame: `${w.x},${w.y},${w.width},${w.height}` })) };
    if (name === "window") { const w = this.of(a.app); return w ? { windowId: w.id, x: w.x, y: w.y, width: w.width, height: w.height } : {}; }
    assert.equal(name, "place");
    if (this.old && a.place === "front") throw new Error("place is left, right, fill or centre");
    const w = this.list.find((o) => o.id === a.window && o.bundle === a.app);
    this.raise(w);
    if (a.place === "front") return { window: w.id };
    if (a.place === "at") { w.x = a.x; w.y = a.y; return { x: w.x, y: w.y, width: w.width, height: w.height, window: w.id }; }
    this.moves++; w.x = a.place === "left" ? 0 : 735;
    return { x: w.x, y: w.y, width: w.width, height: w.height, window: w.id };
  }
  menu(app, path) {
    const last = path.join(">");
    if (!["File>Export as PDF…", "File>Export To>PDF…"].includes(last) || [ID.Pages, ID.Numbers].includes(app) !== /To/.test(last)) throw new Error(`no command ${last}`);
    this.menus.push([this.of(app).title, last]);
    if (this.pushes) this.of(app).x += 72; // the panel is wider than the window at the edge
    if ([ID.Pages, ID.Numbers].includes(app)) this.box = true; else this.panel = { name: this.of(app).title, dir: join(this.home, "Movies") };
    return { chose: path.at(-1) };
  }
  tree() {
    if (this.go) return "0 sheet\n\t1 text field ID: PathTextField, Value: x";
    if (this.box) return "0 standard window Export Your Document\n\t4 button Cancel\n\t5 button Save…";
    if (this.panel) return "0 sheet save\n\t1 text field ID: saveAsNameTextField, Value: x\n\t2 button Save, ID: OKButton\n\t3 button Cancel, ID: CancelButton";
    return "0 standard window Letter\n\t1 text entry area ID: First Text View";
  }
  async click(n) {
    if (this.box && n === 5) { this.box = null; this.panel = { dir: join(this.home, "Movies") }; }
    else if (this.go) this.at = "go"; else if (this.panel && n === 1) this.at = "name";
    else if (this.panel && n === 3) this.panel = null;
    else if (this.panel && n === 2) { if (this.asks) return; const p = join(this.panel.dir, this.panel.name); writeFileSync(p, "%PDF-1.4 pretended"); this.written.push(p); this.panel = null; }
  }
  key(k) { if (k === "cmd+shift+g") { this.go = { text: "" }; this.at = "go"; } else if (/return/i.test(k) && this.go) { this.panel.dir = this.go.text; this.go = null; } }
  type(t) { if (this.at === "go") this.go.text = t; else if (this.at === "name") this.panel.name = t; }
}
const TWO = [["TextEdit", "Letter to Ivo.rtf", 700], ["TextEdit", "Brief German.rtf", 20]], MANY = [["TextEdit", "Letter to Ivo.rtf"], ["Safari", "Lisbon in spring – a guide"], ["Notes", "Budget 2027"], ["Finder", "Downloads"], ["Finder", "Desktop"]];
const at = (d, title) => d.list.find((w) => w.title.startsWith(title)).x, sides = (d, said) => runTwoWindows(deskPlan(said).rounds[0][0].args, { rt: d }, { front: async (app) => d.toFront(app) });

test("two windows of one app: each is placed by itself, and who stood left stays left", async () => {
  const d = new Desk(TWO), r = await sides(d, "Put the two letters side by side for me.");
  assert.equal(r.text, "ok: The two letters are side by side."); assert.equal(at(d, "Brief"), 0); assert.equal(at(d, "Letter"), 735);
  const e = new Desk(TWO); await sides(e, "Put the two letters side by side with the German one on the right."); assert.equal(at(e, "Brief"), 735); assert.equal(at(e, "Letter"), 0);
});
test("windows of several apps by their names, the one in front, an app beside a window", async () => {
  for (const [said, left, right] of [["Put the budget on the left and the letter to Ivo on the right.", "Budget", "Letter"], ["Put this next to the budget", "Letter", "Budget"], ["Put the letter to Ivo next to Safari", "Letter", "Lisbon"], ["Put the two Finder windows side by side", "Downloads", "Desktop"]]) {
    const d = new Desk(MANY), r = await sides(d, said); assert.match(r.text, /^ok: /, `${said}: ${r.text}`); assert.equal(at(d, left), 0, said); assert.equal(at(d, right), 735, said); assert.equal(d.moves, 2);
    assert.deepEqual(d.list.slice(0, 2).map((w) => w.title.split(" ")[0].replace(/:$/, "")).sort(), [left, right].sort(), "nothing covers them");
  }
});
test("unclear, unknown, the same one twice, an older helper: an error, and nothing has moved", async () => {
  const twins = [["TextEdit", "Letter to Ivo.rtf"], ["TextEdit", "Letter to Ana.rtf"], ["Notes", "Letter ideas"]];
  for (const [windows, said, why, o] of [[MANY, "Put these two windows side by side", /5 windows are on the screen/], [twins, "Put the letter next to the budget", /3 windows are called “letter”/], [twins, "Put the letter to Ivo next to the invoice", /no window on the screen is called “invoice”/],
    [MANY, "Put this next to the letter to Ivo", /one and the same/], [TWO, "Put the two letters side by side with the French one on the left", /neither of the two is called “French one”/], [TWO, "Put the two letters side by side", /place is left, right/, { old: true }]]) {
    const d = new Desk(windows, o), r = await sides(d, said); assert.match(r.text, /^error: /, said); assert.match(r.text, why); assert.equal(d.moves, 0);
  }
});

const pdf = async (windows, said, { files = [], ...o } = {}) => {
  const home = mkdtempSync(join(tmpdir(), "desk-")); for (const f of ["Desktop/Travel", "Documents/Invoices", "Downloads", "Movies"]) mkdirSync(join(home, f), { recursive: true });
  for (const f of files) writeFileSync(join(home, f), "old");
  const d = new Desk(windows, { home, ...o }), r = await withWords(said, () => runSavePdf(deskPlan(said).rounds[0][0].args, { rt: d, agent: { said: [said] } }, { home, run: async () => "Great Bridges\n", toFront: async (app) => d.toFront(app) }));
  return { d, home, text: r.text, wrote: d.written.map((p) => p.slice(home.length + 1)) };
};
test("the PDF: this one or one by its name, under the name and in the folder that were said", async () => {
  for (const [windows, said, file, text] of [
    [TWO, "Save this as a PDF.", "Documents/Letter to Ivo.pdf", "ok: Saved as Letter to Ivo.pdf in Documents."], [TWO, "Save this as a PDF called Rent on the desktop", "Desktop/Rent.pdf", "ok: Saved as Rent.pdf on the desktop."],
    [TWO, "Save this as a PDF called electricity on the desktop", "Desktop/Electricity.pdf"], [TWO, "Save this as a PDF called iPhone guide on the desktop", "Desktop/iPhone guide.pdf"],
    [MANY, "Save the budget as a PDF in the Invoices folder", "Documents/Invoices/Budget 2027.pdf"], [TWO, "Save the German letter as a PDF in the folder Travel on my desktop", "Desktop/Travel/Brief German.pdf"],
    [TWO, "Save the brief as a PDF named Trip to Porto in the folder Travel on my desktop", "Desktop/Travel/Trip to Porto.pdf"], [[["Numbers", "Electricity January to April"]], "Save the table as a PDF called electricity on the desktop", "Desktop/Electricity.pdf"], [[["Pages", "Garden plan"]], "Make a PDF of the garden plan and call it Garden 2027", "Documents/Garden 2027.pdf"],
    [[["Notes", "Notes"]], "Export the note as a PDF into the folder Travel on my desktop", "Desktop/Travel/Great Bridges.pdf"],
    [[["Safari", "Bread: my recipe"], ["TextEdit", "Rent.rtf"]], "Save the page as a PDF in my downloads", "Downloads/Bread- my recipe.pdf"],
    [[["Safari", "Bread: my recipe"]], "Save this page as a PDF in my downloads", "Downloads/Bread- my recipe.pdf"]]) {
    const r = await pdf(windows, said);
    assert.deepEqual(r.wrote, [file], `${said}: ${r.text}`); if (text) assert.equal(r.text, text);
  }
});
test("a name that is taken gets a number when it is the document's own, and is refused when it was said; replaced only when asked", async () => {
  assert.deepEqual((await pdf(TWO, "Save this as a PDF on the desktop", { files: ["Desktop/Letter to Ivo.pdf"] })).wrote, ["Desktop/Letter to Ivo 2.pdf"]);
  const no = await pdf(TWO, "Save this as a PDF called Rent on the desktop", { files: ["Desktop/Rent.pdf"] }); assert.match(no.text, /^error: Rent\.pdf is in Desktop already/); assert.equal(no.d.menus.length, 0);
  assert.deepEqual((await pdf(TWO, "Save this as a PDF on the desktop and replace the old one", { files: ["Desktop/Letter to Ivo.pdf"] })).wrote, ["Desktop/Letter to Ivo.pdf"]);
});
test("a file Jarvis made itself is written anew without a question; when that fails, the old one is still there", async () => {
  const home = mkdtempSync(join(tmpdir(), "desk-")), dir = join(home, "Desktop"), file = join(dir, "Rent.pdf"), said = "Save this as a PDF called Rent on the desktop"; for (const f of [dir, join(home, "Movies")]) mkdirSync(f);
  const once = (o = {}) => { const d = new Desk(TWO, { home, ...o }); return withWords(said, () => runSavePdf(deskPlan(said).rounds[0][0].args, { rt: d, agent: { said: [said] } }, { home, run: async () => "", toFront: async (app) => d.toFront(app) })); };
  writeFileSync(file, "of Jarvis"); rememberWritten(file);
  assert.equal((await once()).text, "ok: Saved as Rent.pdf on the desktop."); assert.match(readFileSync(file, "utf8"), /^%PDF/); assert.deepEqual(readdirSync(dir), ["Rent.pdf"]);
  assert.match((await once({ asks: true })).text, /^error/); assert.match(readFileSync(file, "utf8"), /^%PDF/); assert.deepEqual(readdirSync(dir), ["Rent.pdf"]);
  writeFileSync(file, "changed by the user"); assert.match((await once()).text, /^error: Rent\.pdf is in Desktop already/); assert.equal(readFileSync(file, "utf8"), "changed by the user");
});
test("another app, no such folder, a panel that does not close: an error, and no panel stays open", async () => {
  for (const [windows, said, why, o] of [[[["Claude", "Chat"]], "Save this as a PDF", /Claude has no fixed way/], [TWO, "Save this as a PDF in the Taxes folder", /there is no folder Taxes/], [TWO, "Save the invoice as a PDF", /no document on the screen is called “invoice”/], [TWO, "Save this as a PDF", /still open/, { asks: true }],
    [[["Safari", "Bicycle"]], "Export this as a PDF", /exported by its own menu/, { url: "https://docs.google.com/presentation/d/1/edit" }]]) {
    const r = await pdf(windows, said, o); assert.match(r.text, why, said); assert.match(r.text, /^error: /); assert.deepEqual(r.wrote, []); assert.equal(r.d.panel, null);
  }
});
test("“it”, made in another app a moment ago, is not the window in front", async () => {
  setSubject({ app: "Notes" });
  const r = await pdf(TWO, "Save it as a PDF"); assert.match(r.text, /^error: “it” may be what was made in Notes/); assert.equal(r.d.menus.length, 0);
  assert.match((await pdf(TWO, "Now save that page as a PDF called Lakes")).text, /^ok: Saved as Lakes.pdf/); // the page in front is a page
  assert.match((await pdf([["Safari", "Lake Baikal"]], "Save that page as a PDF")).text, /^error: “it” may be/);
  assert.equal((await pdf(TWO, "Save this as a PDF")).wrote.length, 1); forgetSubject();
});

test("a thing that is no name: the table, the note, the page, the web page; two apps that show one stay unclear", async () => {
  const { thing } = await import("../src/agent/desk/find.js"), w = (app, bundle, title) => ({ app, bundle, title, id: title });
  const table = w("Numbers", "com.apple.Numbers", "Highest mountains"), cal = w("Calendar", "com.apple.iCal", "Calendar"), page = w("TextEdit", "com.apple.TextEdit", "Deep Lakes"), web = w("Safari", "com.apple.Safari", "Lake Baikal - Wikipedia"), note = w("Notes", "com.apple.Notes", "Notes"), word = w("Pages", "com.apple.iWork.Pages", "Rent");
  for (const [said, list, want] of [["table", [cal, table], table], ["the calendar", [table, cal], cal], ["page", [web, page], page], ["web page", [page, web], web], ["page", [web, note], web], ["note", [note, web], note], ["spreadsheet", [page, web], null], ["document", [page, word], null], ["kettle", [page], null]]) assert.equal(thing(said, list), want, said);
});

test("the two letters among many pages: the two opened last, when they lie on top; else the open ones are named", async () => {
  const { twoOf } = await import("../src/agent/desk/find.js"), w = (id, title) => ({ id, title, app: "TextEdit", bundle: "com.apple.TextEdit" });
  const old = [w(11, "Untitled 2"), w(12, "Untitled 3"), w(13, "Rent")], en = w(90, "Tess Birthday Party"), fr = w(95, "Untitled 12"), seen = (list) => ({ list, front: "com.apple.TextEdit" });
  assert.deepEqual(twoOf(seen([fr, en, ...old]), { both: "letters" }).map((x) => x.id).sort(), [90, 95]);
  assert.throws(() => twoOf(seen([old[0], fr, en, old[1]]), { both: "letters" }), /not clear which two letters are meant: open are “Untitled 2”, “Untitled 12”/);
});

test("windows are called as the user called them", async () => {
  assert.equal((await sides(new Desk(MANY), "Put the budget on the left and the letter to Ivo on the right.")).text, "ok: The budget is on the left and the letter to Ivo on the right.");
  assert.equal((await sides(new Desk(MANY), "Put the letter to Ivo next to Safari")).text, "ok: The letter to Ivo is on the left and Safari on the right.");
});

test("a window that the save panel pushed aside goes back to where it stood", async () => {
  const home = mkdtempSync(join(tmpdir(), "desk-")); for (const f of ["Desktop", "Movies"]) mkdirSync(join(home, f));
  const d = new Desk(TWO, { home }); d.pushes = true;
  await sides(d, "Put the two letters side by side for me."); const was = d.list[0].x, title = d.list[0].title;
  const r = await runSavePdf({ name: "Letter", folder: "~/Desktop" }, { rt: d }, { home, toFront: async (app) => d.toFront(app) });
  assert.match(r.text, /^ok/); assert.equal(d.list.find((w) => w.title === title).x, was);
});
