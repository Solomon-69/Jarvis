// What a page tells only to screen readers and shows nobody. In GeoGuessr the arrows on the road are called "Go West, Ulica Matije Gupca": the
// street's name is the answer to the game and stands nowhere in the picture (27 Dec 2026). Jarvis plays with what a person sees.
const GAME = /\bGeoGuessr\b/i;
const ARROWS = /\b(Go (?:north|south|east|west)(?:east|west)?|Go (?:back|forward)|Aller vers [^,"\\\n]{3,20}|Ir (?:al|hacia)[^,"\\\n]{3,20}|Nach [^,"\\\n]{3,20})\s*,\s*[^"\\\n;|]+/gi;

export class Unseen {
  constructor() { this.games = new Set(); }

  /** A result of the helper for `app`; `tree`: its text is the whole window, which tells what the page is. */
  clean(app, r) {
    if (!r || typeof r !== "object") return r;
    if (typeof r.text === "string") { if (GAME.test(r.text)) this.games.add(app); else if (/^\s*Window: /.test(r.text)) this.games.delete(app); }
    return this.games.has(app) ? this.deep(r) : r;
  }

  deep(v) {
    if (typeof v === "string") return v.replace(ARROWS, "$1");
    if (Array.isArray(v)) return v.map((x) => this.deep(x));
    return v && typeof v === "object" && !(v instanceof Uint8Array) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.deep(x)])) : v;
  }
}
