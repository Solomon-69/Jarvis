// A route in Maps as one step (src/maps/route.js), in a pretended Maps window whose words are those of the real one of 28 Dec 2026.
import { test } from "node:test";
import assert from "node:assert/strict";
process.env.OPENSKYDIVE_MAPS_ROUTE = "1";
const { fits, readRoute, routeOf, takenAs, waysIn, whenOf } = await import("../src/maps/route.js"), { cardThere } = await import("../src/maps/place.js");

const TAIL = ", Secondary Actions: Scroll To Visible, Cancel", NOW = new Date();
const monthOf = (k) => new Date(NOW.getFullYear(), NOW.getMonth() + k, 1), dayName = (d) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
class Maps {
  constructor({ low = true, ahead = 40, clock = "01:42", half = false } = {}) { Object.assign(this, { low, ahead, clock, half, panel: false, tab: 0, month: 0, day: null, scrolled: false, field: false, typed: "", clicks: 0, set: null, cold: 1, late: 4 }); }
  can(d) { return d >= new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - 1) && d - NOW < this.ahead * 864e5; }
  rows() {
    if (!this.panel) return [["button", `Description: ${this.set ? `Leave at ${this.set.clock}` : "Time and Options"}, ID: SubtitleLabel`, () => { if (this.cold-- > 0) return; this.panel = true; this.tab = 0; if (this.old) this.reads = 0; }], ["tab group", "ID: TransportTypePicker"], ["button", `Description: ${this.to ?? "Zoo"}, ID: IconImage-WaypointNameText`], ["tab (selected)", "Description: Transit, ID: TransitButton, Value: 1"],
      ["text", `Description: ${this.set && this.late-- < 0 ? `37 min, Scheduled every 10 min · ${this.set.tab === 2 ? "18:21" : "10:38"} ETA` : "46 min, Bus scheduled at 05:34 · 06:06 ETA"}, ID: TitleLabel-SubtitleLabel`], ["image", ""], ["text", "Description: 12"], ["text", "Description: 14"]];
    const m = monthOf(this.month), last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(), days = Array.from({ length: last }, (_, i) => new Date(m.getFullYear(), m.getMonth(), i + 1));
    return [["button", "Description: Close, ID: CloseButton", () => { if (this.tab) assert.fail("closing it asks whether to discard"); this.panel = false; }], [`button${this.tab ? "" : " (disabled)"}`, "Description: Done, ID: SaveButtonButton", () => { if (this.field && !this.left) { this.left = true; return; } this.panel = false; this.set = { tab: this.tab, day: this.day, clock: this.clock }; }],
      ...["Leave Now", "Leave At", "Arrive By"].map((t, i) => [`tab${this.tab === i ? " (selected)" : ""}`, `Description: ${t}, ID: OptionLabel, Value: ${+(this.tab === i)}`, () => { this.tab = i; }]),
      ...(this.tab ? [["button", "Description: Previous Month, ID: DatePicker.PreviousMonth", () => { this.month--; }], ["button", "Description: Next Month, ID: DatePicker.NextMonth", () => { this.month++; }],
        ...days.map((d) => [`button${this.can(d) ? (+d === +(this.day ?? new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate())) ? " (selected)" : "") : " (disabled)"}`, `Description: ${dayName(d)}`, () => { this.day = d; }]),
        ["button", `Description: ${this.clock}`, () => { this.field = !this.low || this.scrolled; this.typed = ""; }]] : [])];
  }
  engine = { x: { ax: async () => { if (this.old && this.panel && ++this.reads > 2) { this.old = false; this.panel = false; this.to = "Museum"; this.cold = 0; } return this.rows().map(([r, s], i) => `\t\t${i + 5} ${r} ${s}${r.startsWith("button") || r.startsWith("tab") ? TAIL : ""}`).join("\n"); } },
    plan: async ({ app, steps: [s] }) => {
      assert.equal(app, "Maps");
      if (s.click) { this.clicks++; const [r, , go] = this.rows()[s.click - 5]; assert.ok(!r.includes("disabled"), "nothing that is grey is pressed"); go?.(); }
      if (s.scroll) this.scrolled = true;
      assert.ok(!s.keys, "a row of keys at once loses some in Maps");
      if (/^[\dap]$/.test(s.key ?? "") && this.field) this.typed += s.key;
      if (s.key === "Return") { if (this.field && this.typed && !(this.deaf-- > 0)) { const d = this.typed.replace(/\D/g, ""); this.clock = `${this.half ? String(+d.slice(0, 2)) : d.slice(0, 2)}:${d.slice(2)}${this.half ? ` ${this.typed.at(-1).toUpperCase()}M` : ""}`; } this.typed = ""; this.field = false; }
      return { ok: true };
    } };
}
/** The same window with a clock: what each thing costs, as measured in the log of 28 Dec 2026 (a reading 60 ms, a press 60, the reading after a step 300). */
async function timed(m, route) {
  let t = 0; const { x, plan } = m.engine, ax = x.ax;
  const engine = { x: { ax: async () => { t += 60; return ax(); } }, plan: async (a, hooks) => { t += 60; if (!hooks.skipState?.()) t += 300; return plan(a); } };
  return { said: await readRoute({ url: "", ...route }, { engine, pause: async (ms) => { t += ms; }, now: () => t }), ms: t };
}
const pause = async () => {}, read = (m, route) => readRoute({ url: "", ...route }, { engine: m.engine, pause }), iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const inDays = (n) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + n);

test("an address for a route: our own words for the hour are taken out; other addresses are none", () => {
  assert.deepEqual(routeOf("https://maps.apple.com/?saddr=A&daddr=B&dirflg=r&leave=2026-12-29T10:00"), { url: "https://maps.apple.com/?saddr=A&daddr=B&dirflg=r", leave: "2026-12-29T10:00", arrive: null });
  assert.equal(routeOf("maps://?daddr=B").url, "https://maps.apple.com/?daddr=B"); assert.equal(routeOf("https://maps.apple.com/?q=Louvre"), null); assert.equal(routeOf("https://example.org/?daddr=B"), null); assert.equal(routeOf("~/a.pdf"), null);
});
test("an hour alone is the next time the clock shows it", () => {
  const now = new Date(2026, 11, 28, 9, 30);
  assert.equal(whenOf("10:00", now).day.getDate(), 28); assert.equal(whenOf("9:15", now).day.getDate(), 29); assert.equal(whenOf("2027-05-04T10:00", now).day.getMonth(), 4);
  for (const v of ["", null, "25:00", "soon"]) assert.equal(whenOf(v, now), null);
});
test("without an hour: every way with its time and the minutes on foot, and nothing is pressed", async () => {
  const m = new Maps(), said = await read(m, {}); assert.match(said, /^Maps shows the way[^]*1\. 46 min, Bus scheduled at 05:34 · 06:06 ETA; on foot 12 \+ 14 min/); assert.equal(m.clicks, 0);
});
test("leave at: tomorrow at ten, also when the field lies under a button of a low window; arrive by; and a clock with am and pm", async () => {
  for (const [o, clock] of [[{}, "10:00"], [{ low: false }, "10:00"], [{ half: true, clock: "1:42 AM" }, "10:00 AM"]]) {
    const m = new Maps(o), said = await read(m, { leave: `${iso(inDays(1))}T10:00` });
    assert.match(said, /Set to leave at .* at 10:00\.[^]*1\. 37 min/); assert.deepEqual([m.set.tab, m.set.clock, +m.set.day], [1, clock, +inDays(1)]); assert.doesNotMatch(said, /tell the user/);
  }
  const m = new Maps(); assert.match(await read(m, { arrive: `${iso(inDays(1))}T18:30` }), /arrive by .* 18:30/); assert.equal(m.set.tab, 2);
});
test("the hour is set without reading the window after each key and click: under 7 s, and nothing of the answer is lost", async () => {
  const { said, ms } = await timed(new Maps(), { leave: `${iso(inDays(1))}T10:00` });
  assert.match(said, /Set to leave at .* at 10:00\.[^]*1\. 37 min, Scheduled every 10 min · 10:38 ETA; on foot 12 \+ 14 min/); // On 31 December tomorrow has another year and month to type.
  assert.ok(ms < (inDays(1).getFullYear?.() === new Date().getFullYear() ? 7000 : 7500), `${ms} ms`);
});
test("the card of the same place again is there at once, another one is waited for", async () => {
  const run = async (before, windows) => { let t = 0; const yes = await cardThere(async () => windows.findLast(([from]) => t >= from)[1], before, { now: () => t, pause: async (ms) => { t += ms; } }); return [yes, t]; };
  const card = "\t7 container Description: Castle, ID: PlaceHeaderView", other = card.replace("Castle", "Zoo"), ways = "\t9 button Description: Castle, ID: IconImage-WaypointNameText";
  assert.deepEqual(await run(`${card}\n${ways}`, [[0, `${card}\n${ways}`], [300, card]]), [true, 300], "the ways have gone, its card is there");
  assert.deepEqual(await run(card, [[0, card]]), [true, 900], "nothing will change any more");
  assert.deepEqual(await run(other, [[0, other], [500, card]]), [true, 500]); assert.deepEqual(await run("", [[0, ""], [1500, card]]), [true, 1500]); assert.deepEqual(await run("", [[0, ""]]), [false, 3500]);
});
test("an hour that Maps did not take is typed again; if it never does, the box is left and the ways of now are told", async () => {
  const again = Object.assign(new Maps(), { deaf: 2 }); assert.match(await read(again, { leave: `${iso(inDays(1))}T10:00` }), /Set to leave at .* at 10:00\./);
  const never = Object.assign(new Maps(), { deaf: 99 }), said = await read(never, { leave: `${iso(inDays(1))}T10:00` });
  assert.match(said, /shows the way[^]*could not be set \(the time stayed at 01:42\)[^]*1\. 46 min/); assert.equal(never.panel, false);
});
test("a route that was still there is replaced while its box is open: the hour is set once more on the new one", async () => {
  const m = Object.assign(new Maps(), { old: true, cold: 0 }), said = await read(m, { leave: `${iso(inDays(1))}T10:00` });
  assert.match(said, /Set to leave at .* at 10:00\.[^]*1\. 37 min/); assert.equal(m.to, "Museum");
});
test("ways that belong to now are not taken for those of the hour that was set", () => {
  const ten = { h: 10, m: 0 };
  for (const [w, arrive, yes] of [["42 min, Tram scheduled at 01:21 · 02:01 ETA; on foot 6 + 6 min", false, false], ["37 min, Scheduled every 10 min · 10:38 ETA", false, true], ["37 min, 9:50 AM ETA", true, true], ["37 min, 7:00 PM ETA", true, false], ["11 min · 5,2 km", false, true]]) assert.equal(fits(w, ten, arrive), yes, w);
});
test("next month is turned to; a day too far ahead becomes the same day of the week soon, and that is said", async () => {
  const near = new Maps({ ahead: 70 }); await read(near, { leave: `${iso(inDays(33))}T10:00` }); assert.equal(+near.set.day, +inDays(33));
  for (const n of [40, 75, 120, 300]) { const far = new Maps({ ahead: 10 }), said = await read(far, { leave: `${iso(inDays(n))}T10:00` }); assert.match(said, /does not plan as far ahead as the day asked for: tell the user/); assert.equal(far.set.day.getDay(), inDays(n).getDay()); assert.ok(far.set.day - NOW < 8 * 864e5); }
});
test("what does not work is said and the ways stay; nothing to read gives nothing; it can be switched off", async () => {
  const m = new Maps(); m.engine.plan = async () => ({ ok: false, failed: { error: "no hands" } }); assert.match(await read(m, { leave: "10:00" }), /could not be set \(no hands\)[^]*1\. 46 min/); assert.match(await read(new Maps(), { leave: "soon" }), /not understood/);
  assert.equal(await read({ engine: { x: { ax: async () => "" } } }, {}).catch((e) => e.message), null);
  assert.equal(await readRoute({}, { engine: new Maps().engine, cfg: { agent: { mapsRoute: false } } }), null); assert.deepEqual(waysIn("0 standard window Maps"), []);
  assert.deepEqual(waysIn("\t72 tab group ID: TransportTypePicker\n\t89 generic element Description: 22 min, 02:26 ETA · 1,3 km, 80 m climb, ID: TitleLabel-SubtitleLabel-ElevationChart-SubtitleLabel\n\t92 text Description: Create a Custom Route, Get there another way by building your own walking route., ID: TitleLabel-SubtitleLabel"), ["22 min, 02:26 ETA · 1,3 km, 80 m climb"]);
});

// The two windows of 29 Dec 2026: a name Maps does not know, and a palace in Vilnius that became the one in Luxembourg.
const names = (from, to, below) => [["tab group", "ID: TransportTypePicker"], ["container", "ID: RoutePlanningWaypointList"], ["button", `Description: ${from}, ID: IconImage-WaypointNameText`], ["button", `Description: ${to}, ID: IconImage-WaypointNameText`], ...below].map(([r, s], i) => `\t\t${i + 5} ${r} ${s}${TAIL}`).join("\n");
const BROKEN = [["button", "Description: Time and Options, ID: SubtitleLabel"], ["container", "ID: ErrorScreenView"], ["text", "Description: Ein Problem mit dem Server., ID: TitleLabel"]], LOADING = [["container", "ID: LoadingScreenView"], ["generic element", "Description: Loading routes…, Value: 1"]];
const screen = (show, done = []) => { let reads = 0; return { get reads() { return reads; }, done, engine: { x: { ax: async () => show(++reads) }, plan: async ({ steps }) => { done.push(...steps); return { ok: true }; } } }; };
test("a name Maps does not know is said within a second, in every language, and asks for the place's full name", async () => {
  const m = screen(() => names("Riga railway station", "House of the Black Heads Museum Riga", BROKEN)), said = await read(m, {});
  assert.match(said, /^Maps found no way from “Riga railway station” to “House of the Black Heads Museum Riga”\. It may not know a name/); assert.match(said, /full official or local name or its street/); assert.ok(m.reads <= 4, `${m.reads} reads`);
});
test("a way that goes on loading names the places Maps took; one that comes after a moment is given as always", async () => {
  assert.match(await read(screen(() => names("Vilnius Railway Station", "Grand Ducal Palace", LOADING)), {}), /^Maps found no way from “Vilnius Railway Station” to “Grand Ducal Palace”/);
  const late = screen((n) => names("A", "B", n < 6 ? LOADING : [["text", "Description: 22 min, Bus scheduled at 10:17 · 10:39 ETA, ID: TitleLabel-SubtitleLabel"]]));
  assert.match(await read(late, {}), /^Maps shows the way[^]*1\. 22 min, Bus/);
});
test("no hour is set for a way that does not exist", async () => {
  const m = screen(() => names("Riga railway station", "Black Heads", BROKEN)), said = await read(m, { leave: "10:00" });
  assert.match(said, /^Maps found no way from “Riga railway station” to “Black Heads”/); assert.ok(m.reads <= 14, `${m.reads} reads`);
});
test("the places Maps took are named, and another kind of way than was asked for is said", async () => {
  const tabs = (on) => ["Drive", "Walk", "Transit"].map((n) => [`tab${n === on ? " (selected)" : ""}`, `Description: ${n}, ID: ${n}Button, Value: ${+(n === on)}`]), bus = ["text", "Description: 22 min, Bus scheduled at 10:17 · 10:39 ETA, ID: TitleLabel-SubtitleLabel"], walk = ["generic element", "Description: 22 min, 02:26 ETA · 1,3 km, 80 m climb, ID: TitleLabel-SubtitleLabel-ElevationChart-SubtitleLabel"];
  const at = (on, ...ways) => names("Bristol Temple Meads", "Argyle Battery", [...tabs(on), ...ways]), url = "https://maps.apple.com/?saddr=a&daddr=b&dirflg=r";
  const good = await read(screen(() => at("Transit", bus)), { url }); assert.match(good, /took the places for “Bristol Temple Meads” and “Argyle Battery”/); assert.doesNotMatch(good, /was asked for/);
  for (const ax of [at("Walk", walk), at("Transit", walk)]) assert.match(takenAs(ax, url), /Public transport was asked for, but Maps shows a way on foot: say that plainly/);
  assert.doesNotMatch(takenAs(at("Transit", bus, walk), url), /was asked for/); assert.doesNotMatch(takenAs(at("Walk", walk), url.replace("=r", "=w")), /was asked for/); assert.equal(takenAs("", url), "");
});
test("the town alone is not the station in it", () => {
  const way = (from, to, s) => takenAs(names(from, to, [["text", "Description: 20 min, Bus, ID: TitleLabel-SubtitleLabel"]]), `https://maps.apple.com/?saddr=${encodeURIComponent(s)}&daddr=Castle&dirflg=r`);
  for (const s of ["Ljubljana railway station, Ljubljana, Slovenia", "Ljubljana railway station"]) assert.match(way("Ljubljana", "Ljubljana Castle", s), /“Ljubljana” is probably the town itself and not “Ljubljana railway station”: open the way once more/);
  for (const [took, s] of [["Vilnius Railway Station", "Vilnius railway station, Vilnius"], ["Centrs", "Riga Central Station, Riga"], ["Ljubljana", "Ljubljana, Slovenia"]]) assert.doesNotMatch(way(took, "Castle", s), /town itself/);
});
