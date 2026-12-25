// What the deciding session has been told of each app's screen, so that a later result says only what is new. One view per session:
// a new session starts with an empty one.
import { findRows, slimChange, slimRows, slimText } from "./slim.js";

export class View {
  constructor() { this.seen = new Map(); }
  clear() { this.seen.clear(); }
  key(app) { return String(app ?? "").trim().toLowerCase(); }

  /** The whole screen, or the rows with some words. */
  look(app, tree, { find } = {}) {
    const slim = slimRows(tree);
    if (find) return findRows(slim, find);
    this.seen.set(this.key(app), slim);
    return slimText(slim);
  }

  /** What changed since the session last saw this app: {text, same, whole}. */
  after(app, tree) {
    const slim = slimRows(tree), k = this.key(app), r = slimChange(this.seen.get(k), slim);
    this.seen.set(k, slim);
    return r;
  }
}
