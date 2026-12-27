// Small game pages for the tests, each built another way: what the window says is made from the state of the game, as a browser would say it.
// They keep their own time, tell what was pressed, and know whether an answer was right. The numbers are new each time.
let ids = 100;
const line = (d, n, role, name = "", more = "") => `${"\t".repeat(d)}${n} ${role}${name === "" ? "" : ` ${name}`}${more}`;
const digits = (n) => Array.from({ length: n }, (_, i) => String(i ? Math.floor(Math.random() * 10) : 1 + Math.floor(Math.random() * 9))).join("");

/** `o`: input "field" | "pad" | "signs" (a pad whose last buttons have no name), first digits, showMs, fails at level, next/auto, words. */
export class NumberSite {
  constructor(o = {}) {
    this.o = { input: "field", first: 1, showMs: 800, next: "NEXT", start: "Start", level: (n) => `Level ${n}`, right: "Correct!", wrong: "Wrong!", again: "Try again", ...o };
    this.state = o.state ?? "start"; this.level = 1; this.entry = ""; this.presses = []; this.did = []; this.answers = 0; this.els = new Map(); this.lost = 0;
  }
  go(state, ms, then) { this.state = state; clearTimeout(this.t); if (ms) { this.t = setTimeout(then, ms); this.t.unref?.(); } }
  show() {
    this.entry = ""; this.number = digits(this.o.first + this.level - 1);
    const now = () => this.go("show", this.o.showMs, () => this.go("ask"));
    if (this.o.countdown) { let c = 3; const tick = () => { this.count = c; this.go("count", 110, () => (--c ? tick() : now())); }; tick(); } else now();
  }
  submit() {
    if (!this.entry) return;
    this.answers++;
    const ok = this.entry === this.number && this.level !== this.o.fails;
    if (!ok) { this.lost++; return this.go("lost"); }
    if (this.o.next) return this.go("right");
    this.go("right", 150, () => { this.level++; this.show(); });
  }
  press(n) {
    const name = this.els.get(n);
    this.presses.push(name);
    if (name === undefined) throw new Error(`no element ${n}`);
    if (name === this.o.start || name === this.o.again) { this.level = 1; return this.o.home && name === this.o.again ? this.go("start") : this.show(); }
    if (name === this.o.next && this.state === "right") { this.level++; return this.show(); }
    if (this.state !== "ask" && !this.o.always) return;
    if (/^\d$/.test(name)) this.entry += name; else if (name === "#del") this.entry = this.entry.slice(0, -1); else if (name === "#enter" || name === "Submit") this.submit();
  }
  tree() {
    this.els = new Map();
    const out = ['Window: "Game", App: Safari.', '0 standard window Game', "\t1 toolbar", "\t\t2 text field Address, Value: https://a.example/7", "\t\t3 button Start Page", "\t4 html content Game"], { o, state } = this;
    const row = (role, name, more, key = name) => { const n = ids++; this.els.set(n, key); out.push(line(2, n, role, name, more)); };
    row("heading", "Number Memory Test 2026"); row("text", "A number will appear. If you are wrong, the game is over. The average person reaches level 8.");
    row("link", "Start Free Trial"); row("link", "Next article: sleep");
    if (o.others) { row("button", "Continue", "", "#cookies"); row("button", "Submit", "", "#newsletter"); }
    if (state === "start") row("button", o.start);
    if (state !== "start") { if (o.level) for (const t of [o.level(this.level)].flat()) row("text", t); row("text", "Best: 12 digits"); }
    if (o.visitors && state !== "start") row("text", String(o.visitors + Math.floor(Date.now() / 1e6) % 2));
    if (state === "count") row("text", String(this.count));
    if (state === "show") { if (o.boxes) for (const d of this.number) row("text", d); else row("text", o.group ? this.number.replace(/\B(?=(\d{3})+$)/g, " ") : this.number); if (o.beside) row("text", String(Math.max(1, 4 - Math.floor(Date.now() / 60) % 3))); }
    if (state === "ask" || (o.always && state !== "start")) {
      if (state === "ask") row("text", "What was the number?");
      if (o.input === "field") { row("text field", "", this.entry ? ` Value: ${this.entry}` : "", "#field"); if (o.submit !== null) row("button", "Submit"); }
      else {
        if (this.entry) row("text", this.entry);
        for (const d of "123456789") row("button", d);
        if (o.input === "signs") { row("button", "", "", "#del"); row("button", "0"); row("button", "", "", "#enter"); } else { row("button", "0"); row("button", "⌫", "", "#del"); row("button", "Submit"); }
      }
    }
    if (state === "right") { row("text", o.right); if (o.reveal) for (const d of this.number) row("text", d); if (o.next) row("button", o.next); }
    if (state === "lost") { row("text", o.wrong); row("text", "The number"); row("text", this.number); row("button", o.again); row("button", "Save score"); }
    row("text field", "Share", " Value: https://games.example/number", "#share");
    return out.join("\n");
  }
  /** The hands and eyes a step gets. */
  engine() {
    const x = {
      ax: async () => this.tree(), click: async (_a, n) => { this.press(n); }, probe: async () => ({ labels: [] }),
      key: async (_a, k) => { this.did.push(k); if (k === "cmd+a") this.all = true; if (k === "Return") this.submit(); if (k === "cmd+r") { this.level = 1; this.go("start"); } },
    };
    return { x, typeText: async (_a, t) => { this.did.push("typed"); if (this.state === "ask" || this.o.always) { this.entry = this.all ? t : this.entry + t; this.all = false; } } };
  }
}

/** A board of lights: a row that grows by one each time. `o`: score/level (what the page counts), first, fails at row, image, start as a button or as words.
 * As memozor.com was on 27 Dec 2026: `range`, a page of so many points moves by a part of itself; `turn`, "PLAY" also says that it is the player's turn; a
 * first light that nobody watches is over. `deaf`: so many presses at the start are not taken; `ad`: an advertisement that says "Play"; `tall`: the board's height.
 * `home`: after so many rows the start page is there again, with an icon that pulses, as on the M2 on 27 Dec 2026; `other`: it is another page instead. */
export class PatternSite {
  constructor(o = {}) { this.o = { first: 1, score: (n) => `Score: ${n}`, start: "PLAY", role: "text", image: true, ...o }; this.state = "start"; this.row = []; this.done = 0; this.presses = 0; this.looks = 0; this.els = new Map(); this.title = o.title ?? `Game ${ids++}`; this.zoom = 0; this.starts = 0; this.reloads = 0; }
  add() { this.row.push(Math.floor(Math.random() * 4)); }
  /** The four lights, in the area that is watched. */
  spot(i) { const [x, y, w, h] = this.area ?? [0, 0, 600, 600]; return [x + w * (i % 2 ? 0.7 : 0.3), y + h * (i > 1 ? 0.7 : 0.3)]; }
  begin() { this.row = []; for (let i = 0; i < this.o.first; i++) this.add(); this.at = 0; this.done = 0; this.state = "play"; this.shown = false; if (this.o.turn) setTimeout(() => { if (!this.watching) this.shown = true; }, 150); }
  press(p) {
    if (typeof p === "number") {
      if (this.els.get(p) !== this.o.start) throw new Error(`pressed something else: ${this.els.get(p)}`);
      this.starts++;
      return this.state !== "start" || this.starts <= (this.o.deaf ?? 0) ? undefined : this.begin();
    }
    if (this.state === "home") { this.stray = (this.stray ?? 0) + 1; return; }
    this.presses++;
    if (this.state !== "play") return;
    const want = this.spot(this.row[this.at]), right = p[0] === want[0] && p[1] === want[1] && this.row.length !== this.o.fails;
    if (!right) { this.state = "lost"; return; }
    if (++this.at === this.row.length) { this.at = 0; this.shown = false; setTimeout(() => this.done++, 40); this.add(); if (this.row.length > this.o.home) setTimeout(() => { this.state = "home"; this.homeAt = Date.now(); }, 60); }
  }
  tree() {
    this.els = new Map(); const out = ['Window: "Game", App: Safari.', "0 standard window Game", "\t4 html content Game"], { o } = this, row = (role, name) => { const n = ids++; this.els.set(n, name); out.push(line(2, n, role, name)); };
    if (this.state === "home") {
      for (const t of ["Sequence Memory Test", "Memorize the pattern.", "Statistics", "About the test"]) row("text", t);
      if (o.other) for (const t of ["Dashboard", "Sign up", "Login"]) row("link", t); else { row("text", "Play the Simon game"); row("button", "Start"); }
      return out.join("\n");
    }
    row("heading", "Play the Simon game"); if (o.ad) { row("html content", "Advertisement"); const n = ids++; this.els.set(n, "the advertisement"); out.push(line(3, n, "link", "Play")); }
    row("text", "In training mode mistakes are welcome! If you are wrong, the row is shown again until you get it right.");
    if (o.score) row("text", o.score(this.done)); if (o.level) row("text", o.level(this.row.length || 1)); row("text", "Your high score: 99");
    if (o.image) row("image", "board"); if (this.state === "start") row(o.role, o.start); else row("text", o.turn ? (this.shown ? "PLAY" : "WATCH") : "One mistake and it is over");
    if (this.state === "lost") { row("text", "Game over"); row("text", "PLAY AGAIN"); }
    row("text", "How to play");
    return out.join("\n");
  }
  frames(n) {
    const name = String(this.els.get(n)); if (name === "undefined") throw new Error("no such element");
    if (name === "Advertisement") return this.o.ad === "over" ? { left: 0, top: 80, width: 600, height: 60 } : { left: 0, top: 700, width: 600, height: 100 };
    if (name === "board" && this.o.tall) { const k = [1, 0.85, 0.75, 0.5][this.zoom]; return { left: 60, top: 160 * k - (this.scrolled ?? 0), width: 500 * k, height: this.o.tall * k }; }
    if (name === "board") return { left: 60, top: 160 + (this.o.low ?? 0) - (this.scrolled ?? 0), width: 500, height: this.o.cut ? 900 : 480 };
    if (/^(?:Score|Level)/.test(name)) return { left: 60, top: 130, width: 100, height: 20 };
    return name === "How to play" ? { left: 60, top: 700, width: 200, height: 20 } : { left: 60, top: 100, width: 300, height: 20 };
  }
  engine() {
    let stop = null, halt = false;
    const x = {
      ax: async () => this.tree(), click: async (_a, p) => this.press(p), key: async (_a, k) => { if (k === "cmd+r") { this.state = "start"; this.reloads++; } if (k === "cmd+-") this.zoom = Math.min(3, this.zoom + 1); if (k === "cmd+=") this.zoom--; }, lastSize: () => ({ width: 1200, height: 1600 }), watchStop: async () => { halt = true; stop?.(); }, probe: async () => null, page: async () => ({ title: this.title }),
      scroll: async (_a, _t, way, pages) => { const far = (this.o.range ? this.o.range / 4 : 800) * pages; this.scrolled = (this.scrolled ?? 0) + (way === "down" ? far : -far); },
      op: async (op, a) => (op === "window" ? { x: 0, y: 0, width: 600, height: 800 } : { x: 1, y: 1, label: "", ...this.frames(a.index) }),
      watch: async (_a, ask) => {
        this.looks++; this.area = ask.area; halt = false; this.watching = true;
        for (const end = Date.now() + (ask.firstMs ? 400 : 1500); !halt && Date.now() < end; await new Promise((r) => { stop = r; setTimeout(r, 20); })) if (this.state === "home") { await new Promise((r) => { stop = r; setTimeout(r, 1200); }); return { ms: 1200, spots: Array.from({ length: 6 }, (_, i) => [300, 100, i]) }; } else if (this.state === "play" && !this.shown) { this.shown = true; await new Promise((r) => setTimeout(r, 420)); return { ms: 400, spots: this.row.map((s, i) => [...(this.o.outside ?? this.spot(s)), i]) }; }
        this.watching = false;
        return { ms: ask.firstMs ?? 1500, spots: [] };
      },
    };
    return { x, act: async (app, step, _l, hooks) => { const { direction, pages } = step.scroll; await x.scroll(app, await hooks.target(step.scroll.target), direction, pages); } };
  }
}
