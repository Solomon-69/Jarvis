// look-up/against-pages.js: a price or a time in a table that stands on no page read for its place is named, once, and nothing else is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cents, possiblePrices, possibleTimes, pricesIn, saysFree, timesIn } from "../src/agent/look-up/amounts.js";
import { alsoRead, doubts, notRead, readFor, rowsOf, sourcesOf, undecided, wrote } from "../src/agent/look-up/against-pages.js";
import { allRead, goOn } from "../src/agent/look-up/meanwhile.js";
import { DelegateRun } from "../src/agent/delegate.js";

const place = (name, text, found = []) => ({ name, facts: ["opening hours", "ticket price adult child"], found, text, pages: [] });
const table = (...rows) => ["| Place | Opening hours | Adult | Child (9) | Day |", ...rows].join("\n");
const said = (text, ...sources) => notRead(rowsOf("textedit", { text }), sources).map((d) => `${d.cell} ${d.value}`);
const on = async (fn) => { process.env.OPENSKYDIVE_CHECK_FACTS = "1"; try { return await fn(); } finally { delete process.env.OPENSKYDIVE_CHECK_FACTS; } };

test("one price, however it is written", () => {
  for (const s of ["€15.40", "15,40 €", "EUR 15.40", "15.40 euros"]) assert.deepEqual([...pricesIn(s)], [1540], s);
  assert.equal(cents("1.250,50"), 125050); assert.equal(cents("1,250"), 125000); assert.equal(cents("15,4"), 1540);
  assert.deepEqual([...pricesIn("€10–15")], [1000, 1500]);
  assert.deepEqual([...pricesIn("ages 3–15, Krakow 20, 14 May 2027")], []);
  assert.ok(possiblePrices("Adulte 14,00").has(1400)); assert.ok(possiblePrices("Reduced 7").has(700)); assert.ok(!possiblePrices("Built in 26 months by 30 people who had never seen a bridge like it").has(2600));
});
test("one time, however it is written", () => {
  for (const s of ["5:30pm", "17:30", "17h30", "5.30 p.m."]) assert.deepEqual([...timesIn(s)], [1050], s);
  assert.deepEqual([...timesIn("Mon 10–19")], [600, 1140]);
  assert.deepEqual([...timesIn("Mon 10–19, Wed–Fri 9–18, closed Tue")], [600, 1140, 540, 1080]);
  assert.ok(possibleTimes("open 10 to 6").has(1080)); assert.ok(possibleTimes("last entry 5.30").has(1050));
});
test("free is said in the page's language", () => {
  for (const s of ["Entrance is free", "gratuit pour les enfants", "Eintritt frei", "Under 18: €0", "zdarma"]) assert.ok(saysFree(s), s);
  for (const s of ["Freitag 10:00", "€0.50 fee", "Reduced €10", "Freiburg"]) assert.ok(!saysFree(s), s);
});
test("the three mistakes of 28 Dec 2026 are found, and the right values beside them are not", () => {
  const uffizi = place("Uffizi Gallery Florence", "Tuesday to Sunday 8.15 - 18.30\nFull price €25 at the office, €29 with booking"), zwinger = place("Zwinger Dresden", "The courtyard is open daily 6:00 a.m. to 10:00 p.m. Admission free");
  assert.deepEqual(said(table("| Uffizi Gallery | Tue–Sun 8:15–18:30 | €26 | €30 booked | Day 1 |", "| Zwinger courtyard | Daily 6:00–22:30 | Free | Free | Day 2 |"), uffizi, zwinger), ["C2 26", "D2 30", "B3 22:30"]);
  assert.deepEqual(said(table("| Uffizi Gallery | Tue–Sun 8:15–18:30 | €25 | €29 booked | Day 1 |", "| Zwinger courtyard | Daily 6am–10pm | Free | Free | Day 2 |"), uffizi, zwinger), []);
});
test("what is said to be unsure, summed up or planned is left alone", () => {
  const zoo = place("Zoo Basel", "Open 8:00 to 18:30. Adults CHF 22, children CHF 10");
  assert.deepEqual(said("| Place | Opening hours | Adult | Family total | Arrive |\n| Zoo Basel | Daily 8:00–18:30 | about CHF 25; check | CHF 54 | 9:15 |\n| Total | | CHF 99 | CHF 54 | |", zoo), []);
});
test("ages and dates are no opening times", () => {
  const zoo = place("Edinburgh Zoo", "10am to 6pm. Adult £30, child 3-15 £22.50");
  assert.deepEqual(said(table("| Edinburgh Zoo | Daily 10 am–6 pm | 30.00 £ | £22.50 (3–15) | Day 1 |"), zoo), []);
  assert.deepEqual(said(table("| Edinburgh Zoo | Daily 10 am–6 pm (1–31 May) | £30 | £22.50, ages 3–15 | Day 1 |"), zoo), []);
});
test("a value of another place does not count for this one", () => {
  const a = place("Museum Tinguely", "Adults CHF 18, 11:00-18:00"), b = place("Kunstmuseum Basel", "Adults CHF 25, 10:00-18:00");
  assert.equal(sourcesOf(["Museum Tinguely"], [a, b]).own[0], a);
  assert.deepEqual(said(table("| Museum Tinguely | 11:00–18:00 | CHF 25 | CHF 18 | Day 1 |", "| Kunstmuseum | 10:00–18:00 | CHF 25 | CHF 25 | Day 2 |"), a, b), ["C2 25"]);
});
test("a row nobody can place is held against everything, and one of which nothing was read against nothing", () => {
  const a = place("Duomo di Milano", "€18, 9:00-19:00"), b = place("Teatro", "");
  assert.deepEqual(said(table("| Cathedral roof | 9:00–19:00 | €18 | €44 | Day 1 |"), a), ["D2 44"]);
  assert.deepEqual(said(table("| Teatro | 9:00–19:00 | €18 | €44 | Day 1 |"), a, b), []);
});
test("it is told once with the page's words, followed through a correction, and silent without a look_up", () => on(() => {
  const run = { said: ["a table please"] }, zoo = place("Edinburgh Zoo", "Adult £30.50 and child £22, 10:00-18:00", ["10:00-18:00", "Adult £30.50 and child £22"]);
  wrote(run, "textedit", { text: table("| Edinburgh Zoo | 10:00–18:00 | £31 | £22 | Day 1 |") }); assert.equal(doubts(run, {}), "");
  readFor(run, [zoo]); wrote(run, "textedit", { text: table("| Edinburgh Zoo | 10:00–18:00 | £31 | £22 | Day 1 |") });
  const first = doubts(run, {}); assert.match(first, /C2: 31 \(Edinburgh Zoo\)\. Read there: Adult £30\.50/); assert.equal(doubts(run, {}), "");
  wrote(run, "textedit", { action: "edit_table", cells: { C2: "£30.50" } }); assert.equal(run.tables[0].rows[1][2], "£30.50"); assert.equal(doubts(run, {}), "");
  wrote(run, "textedit", { action: "edit_table", cells: { D2: "£19" } }); assert.match(doubts(run, {}), /D2: 19/);
  wrote(run, "textedit", { action: "edit_table", cells: { D2: "£18" } }); assert.equal(doubts(run, {}), "", "twice at most");
}));
test("what the user said or another tool showed counts too, and it can be switched off", () => on(() => {
  const make = () => { const run = { said: ["the child's ticket was £19"] }; readFor(run, [place("Zoo", "Adult £30")]); return run; };
  const run = make(); alsoRead(run, "observe", {}, { content: [{ text: "Senior £27" }] });
  wrote(run, "make_table", { rows: [["Place", "Adult", "Child", "Senior"], ["Zoo", "£30", "£19", "£27"]] }); assert.equal(doubts(run, {}), "");
  const off = make(); wrote(off, "make_table", { rows: [["Place", "Adult"], ["Zoo", "£77"]] }); assert.equal(doubts(off, { cfg: { agent: { checkFacts: false } } }), ""); assert.match(doubts(off, {}), /B2: 77/);
}));
test("a table that was written does not prove itself", () => {
  const run = {}; readFor(run, [place("Zoo", "Adult £30")]);
  alsoRead(run, "textedit", { text: table("| Zoo | 9:00–17:00 | £77 | £1 | |") }, { content: [{ text: "saved: £77" }] }); alsoRead(run, "textedit", { action: "edit_table", cells: { C2: "£78" } }, { content: [{ text: "£78" }] });
  assert.equal(run.otherText, undefined);
});
test("the words for the user wait until the pages are read, and then for the doubt", () => on(async () => {
  const rt = { log() {}, cfg: {} }, run = new DelegateRun({ id: "r", instruction: "a table of the zoo", hub: {}, rt, emit() {} }); let done;
  run.arm = () => {}; run.execute = async () => ({ content: [{ type: "text", text: "ok: saved" }] }); run.withInbox = (r) => r;
  const zoo = place("Zoo", "", []); readFor(run, [zoo]);
  goOn(rt, run, new Promise((r) => { done = r; }));
  const answer = run.withSay("textedit", { say: "It is there.", text: table("| Zoo | 9:00–17:00 | £77 | Free | |") });
  setTimeout(() => { zoo.text = "Adult £30, children free, 9:00-17:00"; done(""); }, 20);
  const r = await answer; assert.ok(!r.said); assert.match(r.content.at(-1).text, /C2: 77/); assert.equal(run.result, undefined);
  await allRead(rt, {}); // another task waits for nothing
}));
test("a day the user asked for is not left open", () => on(() => {
  const ask = "a table with opening hours, the price and the day on which we go there", rows = rowsOf("textedit", { text: table("| Zoo | 9:00–17:00 | £30 | Free | To decide |", "| Castle | 9:00–17:00 | £30 | Free | Day 2 |", "| Total | | £60 | | |") });
  assert.deepEqual(undecided(rows, ask), ["E2"]); assert.deepEqual(undecided(rows, "a table with the opening hours"), []);
  const run = { said: [ask] }; readFor(run, [place("Zoo", "Adult £30, children free, 9:00-17:00"), place("Castle", "Adult £30, children free, 9:00-17:00")]);
  run.tables = [{ name: "", rows }]; assert.match(doubts(run, {}), /^E2: the user asked for the day/); assert.equal(doubts(run, {}), "");
}));

// What somebody who had not built it found wrong (29 Dec 2026).
test("prices, free entry and times in eight languages", () => {
  for (const [s, n] of [["Biglietto intero: 25", 25], ["General: 12", 12], ["Precio: 12", 12], ["Voksne: 120,-", 120], ["Dospělí 250,-", 250], ["Základní vstupné 250", 250]]) assert.ok(possiblePrices(s).has(n * 100), s);
  for (const s of ["Entrada gratuita", "Vstup volný", "Der Eintritt ist frei.", "Ingresso libero", "Admission: none"]) assert.ok(saysFree(s), s);
  for (const [s, h] of [["de 9 heures à 21 h 45", 9], ["dalle 9 alle 19", 19], ["od 9 do 17 hodin", 17], ["from 9 until 5", 17], ["Open 24 hours", 0]]) assert.ok(possibleTimes(s).has(h * 60), s);
  for (const s of ["about 2 h", "allow 2–3 hours", "closed 24.12.", "from 01.11."]) assert.equal(timesIn(s).size, 0, s);
  assert.ok(!possiblePrices("Tickets from 29 Dec").has(2900)); assert.ok(!possiblePrices("Adults €25, under 18 free").has(1800));
});
test("free for children, wifi or a cancellation is not free for grown-ups", () => {
  for (const t of ["Adults €25. Free cancellation", "Adults €25. Free wifi", "Adults €25. Under 18s free"]) assert.deepEqual(said("| Place | Adult |\n| Louvre | Free |", place("Louvre", t)), ["B2 free"], t);
  assert.deepEqual(said("| Place | Adult |\n| Louvre | Gratis |", place("Louvre", "Adults €25")), ["B2 free"]);
  assert.deepEqual(said("| Place | Adult | Child |\n| Louvre | €25 | Free |\n| Tate | Free | Free |", place("Louvre", "Adults €25. Under 18s free"), place("Tate", "Admission is free for everyone, exhibitions £18")), []);
});
test("a bare number under a price heading is a price; one worked out from a price that was read is none of the page's", () => {
  assert.deepEqual(said("| Place | Price (€) |\n| Louvre | 26 |", place("Louvre", "Adults €25")), ["B2 26"]);
  assert.deepEqual(said("| Place | Adult | Two adults |\n| Louvre | €29 (about £25) | 2 × €29 = €58 |", place("Louvre", "Adults €29")), []);
});
test("a page read by its address belongs to its place, and a second search for a place does not hide the first", () => {
  assert.deepEqual(said("| Place | Adult |\n| Prado Museum | €15 |", place("Prado Museum", "10:00-20:00"), { ...place("museodelprado.es", "General admission €15") }), []);
  assert.deepEqual(said("| Place | Adult | Child |\n| JORVIK Viking Centre | £17.50 | £12 |\n| York Dungeon | £17.50 | £9 |", place("Jorvik Viking Centre York", "Adult £17.50"), place("JORVIK Viking Centre tickets prices", "Child £12"), place("York Dungeon", "Adult £22, child £9")), ["B3 17.50"]);
});
test("every table of a task is held against the pages, also beyond column Z, and seeing it again proves nothing", () => on(() => {
  const run = { said: [] }; readFor(run, [place("Louvre", "Adults €25"), place("Orsay", "Adults €16")]);
  wrote(run, "textedit", { save_path: "~/A.rtf", text: "| Place | Adult |\n| Louvre | €30 |" }); alsoRead(run, "observe", { app: "TextEdit" }, { content: [{ text: "Louvre €30" }] }); alsoRead(run, "files", { path: "~/A.rtf" }, { content: [{ text: "Louvre €30" }] });
  wrote(run, "textedit", { save_path: "~/B.rtf", text: "| Place | Adult |\n| Orsay | €16 |" });
  assert.match(doubts(run, {}), /In “a” B2: 30 \(Louvre\)/);
  const wide = { said: [] }; readFor(wide, [place("Louvre", "Adults €25")]); wrote(wide, "make_table", { rows: [["Place", ...Array(27).fill("Adult")], ["Louvre", ...Array(27).fill("€25")]] });
  assert.equal(doubts(wide, {}), ""); wrote(wide, "make_table", { action: "edit_table", cells: { AB2: "€99" } }); assert.match(doubts(wide, {}), /AB2: 99/);
}));
const waits = () => {
  const rt = { log() {}, cfg: {} }, run = new DelegateRun({ id: "r", instruction: "a table of the zoo", hub: { send() { run.pushed = true; } }, rt, emit() {} }); let done;
  run.arm = () => {}; readFor(run, [place("Zoo", "")]); goOn(rt, run, new Promise((r) => { done = r; }));
  return { rt, run, done };
};
test("what the user says or stops while the pages are awaited gets through at once", async () => {
  const a = waits(), first = a.run.call("reply", { text: "Done." }); await new Promise((r) => { setTimeout(r, 10); });
  a.run.steer("also add the castle"); const r = await first; assert.match(r.content[0].text, /also add the castle/); assert.equal(a.run.result, undefined); assert.ok(!a.run.pushed);
  a.done("news of the zoo"); await a.rt.meanwhile.promise; assert.match((await a.run.call("reply", { text: "Done." })).content[0].text, /news of the zoo/, "kept for the next answer");
  const b = waits(), t = Date.now(), second = b.run.call("reply", { text: "Done." }); await new Promise((r2) => { setTimeout(r2, 10); });
  b.run.stop(); assert.match((await second).content[0].text, /user stopped/); assert.ok(Date.now() - t < 1000); b.done("");
});
test("a value that stays in the table after it was named is named once more, and never a third time", () => on(() => {
  const run = { said: [] }; readFor(run, [place("Gediminas Tower", "Daily 10:00-20:00, adults €8")]);
  wrote(run, "textedit", { text: "| Place | Opening hours | Adult | Child |\n| Gediminas Tower | 10:00–20:00; last entry 19:30 | €8 | €3 |" });
  assert.match(doubts(run, {}), /^These values[^]*B2: 19:30/); assert.equal(doubts(run, {}), "", "nothing was written since");
  wrote(run, "textedit", { action: "edit_table", cells: { D2: "Not found" } }); assert.match(doubts(run, {}), /^Still there although no page says it: B2: 19:30\./);
  wrote(run, "textedit", { action: "edit_table", cells: { C2: "€8" } }); assert.equal(doubts(run, {}), "");
}));
