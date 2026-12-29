// What a step points at, by the name a person would use. {press: "Send"} is looked up in the window as it is now, waited for when it
// is not there yet (the next page, a sheet on its way), and pressed only when one thing fits: an exact name before a part of one, what
// can be pressed before what cannot, and the inside of an open sheet or dialog before the window behind it.
import { readLine } from "./slim.js";

export const WAIT_MS = 4000;
const EVERY_MS = 60;
// A screen that has not changed for this long, with nothing loading, will not bring the thing any more: say so at once, not after 4 s.
const STILL_MS = 900;
const BUSY = /IsPageLoaded=false|progress indicator|busy indicator|\bLoading\b/i;
const PRESS = /button|link|field|area|combo box|check ?box|switch|slider|stepper|triangle|^tab$|menu item|option|row|cell|image/;
const FIELD = /field|text (?:entry )?area|combo box|search/;
const OVER = /^(?:sheet|dialog|system dialog|popover|alert)$/;
/** A window or a whole page bears the name of its tab. To click it is to click whatever lies in its middle: that opened a letter in Gmail (29 Dec 2026). */
const WHOLE = /window$|^html content$|^split group$|^application$/;
const norm = (s) => String(s ?? "").toLowerCase().replace(/[\u200b-\u200f\u2060]/g, "").replace(/\.\.\./g, "…").replace(/…$/, "").replace(/\s+/g, " ").trim();
const ROLE_WORD = /^(button|link|field|text field|search field|check ?box|switch|tab|row|menu button|pop up button|radio button|image|slider)\s+(.+)$/i;

/** The part of the tree that is in front: the last open sheet or dialog with something in it, else all of it. */
function inFront(els) {
  for (let i = els.length - 1; i >= 0; i--) {
    if (!OVER.test(els[i].role)) continue;
    let j = i + 1;
    while (j < els.length && els[j].depth > els[i].depth) j++;
    if (els.slice(i + 1, j).some((e) => /button/.test(e.role))) return els.slice(i, j);
  }
  return null;
}

const say = (e) => `${e.n} ${e.role} "${(e.name || e.help || e.value || e.id).slice(0, 50)}"`;

/** {n} of the one element that fits, {many: [...]} or {none: true}. field: only something to type in. */
export function findNamed(tree, want, { field = false, popup = false } = {}) {
  const all = [];
  for (const l of String(tree ?? "").split("\n")) { const e = readLine(l); if (!e) continue; if (e.role === "menu bar") break; all.push(e); }
  const m = ROLE_WORD.exec(String(want).trim()), wants = [{ w: norm(want), role: null }, ...(m ? [{ w: norm(m[2]), role: m[1].toLowerCase().replace("checkbox", "check box") }] : [])];
  const front = inFront(all), whole = field ? null : all.find((e) => WHOLE.test(e.role) && norm(e.name) === norm(want));
  if (field && /^(?:the )?search(?: (?:field|box|bar))?$/.test(norm(want))) {
    const box = (front ?? all).filter((e) => /search/.test(e.role) && FIELD.test(e.role));
    if (box.length === 1) return { n: box[0].n, el: box[0] };
  }
  for (const els of front ? [front, all] : [all]) for (const { w, role } of wants) {
    if (!w) continue;
    const pool = els.filter((e) => !WHOLE.test(e.role) && (field ? FIELD.test(e.role) : popup ? /pop ?up|menu button|combo/.test(e.role) : true) && (!role || e.role.includes(role)));
    const names = (e) => [e.name, e.id, e.help, FIELD.test(e.role) || !/button|link/.test(e.role) ? e.value : ""].map(norm).filter(Boolean);
    for (const fits of [(n) => n === w, (n) => n.startsWith(w), (n) => w.length > 2 && n.includes(w)]) {
      const hits = pool.filter((e) => names(e).some(fits));
      if (!hits.length) continue;
      const press = hits.filter((e) => PRESS.test(e.role)), strong = press.filter((e) => /button|link|tab|check|switch|field/.test(e.role) && !e.states.includes("disabled"));
      const best = strong.length ? strong : press.length ? press : hits;
      // A thing and its own label are one: a text inside a link, a cell in its row.
      const lone = best.filter((e, i) => !best.some((o, j) => j < i && o.depth < e.depth && within(els, o, e)));
      if (lone.length === 1) return { n: lone[0].n, el: lone[0] };
      return { many: lone.slice(0, 6).map(say) };
    }
  }
  if (popup) { // a pop-up menu often has its name in the words just before it: "Format: [JPEG]"
    const els = front ?? all, w = norm(want).replace(/:$/, ""), at = els.findIndex((e) => /text/.test(e.role) && [e.name, e.value].map((v) => norm(v ?? "").replace(/:$/, "")).includes(w));
    const next = at < 0 ? null : els.slice(at + 1, at + 4).find((e) => /pop ?up|menu button/.test(e.role));
    if (next) return { n: next.n, el: next };
    return findNamed(tree, want, { field });
  }
  if (field) { // the only field there is, when its own name says nothing
    const f = (front ?? all).filter((e) => FIELD.test(e.role) && !e.states.includes("disabled"));
    if (f.length === 1) return { n: f[0].n, el: f[0] };
  }
  return { none: true, near: near(front ?? all, norm(want)), ...(whole && { whole: true }) };
}

function within(els, outer, inner) {
  const a = els.indexOf(outer), b = els.indexOf(inner);
  for (let i = a + 1; i <= b; i++) if (els[i].depth <= outer.depth) return false;
  return b > a;
}

/** Things to press whose name shares a word with `want`, for the error. */
function near(els, want) {
  const words = want.split(/[^\p{L}\d]+/u).filter((w) => w.length > 2), list = els.filter((e) => PRESS.test(e.role) && (e.name || e.help));
  const some = list.filter((e) => words.some((w) => norm(e.name || e.help).includes(w)));
  return (some.length ? some : list.filter((e) => /button|link|tab/.test(e.role))).slice(0, 8).map(say);
}

export class TargetError extends Error {}

/** (target) => what the executor takes. A name is looked for until it is there, at most `waitMs`. */
export function namedTargets(x, app, { signal, waitMs = WAIT_MS, now = Date.now, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)) } = {}) {
  return async (target, { field = false, popup = false } = {}) => {
    if (typeof target === "string" && /^\d+$/.test(target.trim())) return Number(target);
    if (typeof target !== "string") return target;
    const end = now() + waitMs;
    let seen = null, since = now();
    for (let last; ; ) {
      if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error("aborted");
      try {
        const tree = await x.ax(app);
        if (tree !== seen || BUSY.test(tree)) { seen = tree; since = now(); }
        last = findNamed(tree, target, { field, popup });
      } catch (e) { if (now() >= end) throw e; last = null; }
      if (last?.n !== undefined) return last.n;
      if (last?.whole) throw new TargetError(`"${target}" is the window or page itself, and it is in front already: there is nothing to click for it.`);
      if (last?.many) throw new TargetError(`"${target}" fits ${last.many.length} things: ${last.many.join("; ")}. Give the number of the one you mean.`);
      const still = last && now() - since >= STILL_MS;
      if (still || now() >= end) throw new TargetError(`nothing called "${target}" came up in ${app}${still ? ", and the screen has stopped changing" : ` within ${Math.round(waitMs / 1000)} s`}.${last?.near?.length ? ` There is: ${last.near.join("; ")}.` : ""}${/in all, those in view follow\)/.test(seen ?? "") ? " A long list there is only read where it is in view: scroll in it, or use its search." : ""} Use one of these, a menu step, or observe with find.`);
      await sleep(EVERY_MS);
    }
  };
}
