// Number games that never say "right": the next number stands there at once, the answer gets longer, or the page only says that all is done
// (src/fast/games/number.js). The first is the page of the everyday tester, which was given up three times on 27 Dec 2026.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fastStep } from "../src/fast/steps.js";

let ids = 5000;
/** `kind`: "next" (the form goes, the next number comes at once), "field" (the field stays and is emptied, a gap before the number), "digits" (says how many digits). */
class Silent {
  constructor(o = {}) { Object.assign(this, { kind: "next", levels: 5, fails: 0, show: (l) => 120 + 40 * l, over: "words", last: "done", ...o }); this.state = "start"; this.level = 0; this.value = ""; this.shown = 0; this.answers = 0; }
  next() {
    this.level++; this.value = ""; this.number = Array.from({ length: this.level + 2 }, () => 1 + Math.floor(Math.random() * 9)).join("");
    const show = () => { this.state = "show"; const ms = this.show(this.level); this.shown += ms; setTimeout(() => { this.state = "ask"; }, ms); };
    if (this.kind === "next") show(); else { this.state = "gap"; setTimeout(show, 150); }
  }
  send() {
    this.answers++;
    if (this.value !== this.number || this.level === this.fails) { this.state = this.over === "words" ? "wrong" : "start"; return; }
    if (this.level === this.levels) { this.state = "done"; return; }
    this.next();
  }
  tree() {
    const { state: s, kind } = this, out = ['Window: "Numbers", App: Safari.', "0 standard window Numbers", "\t1 html content Numbers"]; this.els = new Map();
    const row = (role, name, more = "", key = name) => { const n = ids++; this.els.set(n, key); out.push(`\t\t${n} ${role}${name && ` ${name}`}${more}`); };
    row("heading", "Number memory"); row("text", s === "done" ? "All 5 levels done" : s === "wrong" ? `Wrong. Level ${this.level}` : "Remember the number, then type it.");
    if (s === "start") row("button", "Start"); if (s === "wrong") row("button", "Try again");
    if (s === "show") row("heading", this.number);
    if (kind === "digits" && ["ask", "show", "gap"].includes(s)) row("text", `Type the ${this.level + 2} digits`);
    if (s === "ask" || (kind === "field" && ["show", "gap"].includes(s))) { row("text field", "Your answer", this.value && `, Value: ${this.value}`, "#field"); row("button", "Send"); }
    return out.join("\n");
  }
  press(n) { const k = this.els.get(n); if (k === "Start" || k === "Try again") { this.level = 0; this.next(); } else if (k === "Send" && this.state === "ask") this.send(); }
  play(until) {
    const x = { ax: async () => this.tree(), click: async (_a, n) => this.press(n), key: async () => {}, page: async () => ({ title: "Numbers", url: this.url ?? "http://127.0.0.1:8/numbers" }) };
    return fastStep({ x, typeText: async (_a, t) => { if (this.state === "ask") this.value = t; } }, "Safari", { play: "number memory", until }, { target: async (t) => t, on: async () => {} });
  }
}
for (const kind of ["next", "field", "digits"]) test(`five levels without a word (${kind})`, async () => {
  const site = new Silent({ kind }), from = Date.now();
  assert.match(await site.play("level 5"), /^5 numbers right, the last one 7 digits long/); assert.equal(site.answers, 5);
  const more = (Date.now() - from - site.shown) / 5; assert.ok(more < 700, `${Math.round(more)} ms for each level besides the showing`);
  if (process.env.SHOW) console.log(`MEASURED ${kind}: ${Math.round(more)} ms`);
});
test("a goal before the last level ends there; one after it is an error that says how far it came", async () => {
  const site = new Silent(); assert.match(await site.play("level 3"), /^3 numbers right/); assert.equal(site.answers, 3);
  await assert.rejects(() => new Silent().play("level 8"), /^Error: the game has no more levels: 5 numbers right/);
});
test("lost: by its words, and by the start button alone", async () => {
  await assert.rejects(() => new Silent({ fails: 3 }).play("level 5"), /^Error: lost at level 3: 2 numbers right/);
  for (const kind of ["next", "field"]) { const site = new Silent({ kind, fails: 3, over: "button" }), from = Date.now(); await assert.rejects(() => site.play("level 5"), /^Error: lost.*: 2 numbers right, the last one 4 digits long/); assert.equal(site.answers, 3); assert.ok(Date.now() - from - site.shown < 4000); }
});
test("another page: ended soon, with how far it came", async () => {
  const site = new Silent(); site.next = ((next) => function () { if (this.level < 2) return next.call(this); this.url = "http://127.0.0.1:8/weather"; this.at = Date.now(); this.tree = () => 'Window: "Weather", App: Safari.\n0 standard window Weather\n\t1 html content Weather\n\t\t2 text Sunny all day\n\t\t3 text Tomorrow rain'; })(site.next);
  await assert.rejects(() => site.play("level 5"), /the page of the game is gone, another one is there: 1 number right so far/); assert.ok(Date.now() - site.at < 2000, `${Date.now() - site.at} ms`);
});
