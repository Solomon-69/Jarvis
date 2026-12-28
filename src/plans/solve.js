// Finds a plan that keeps every rule: starts somewhere, and moves or exchanges single things, sometimes also for the worse, until nothing is broken any
// more. A school week for four classes takes a few hundredths of a second. Every change is counted only where it matters.
import { blocksOf, concerned, keysOf, meets, named, pairsOf } from "./model.js";

const ids = () => { const m = new Map(); return { of: (k) => { if (!m.has(k)) m.set(k, m.size); return m.get(k); }, get size() { return m.size; } }; };
const HOT = 0.9, COLD = 0.12, ROUND = 120_000, BREATH = 4000, POLISH_MS = 700;
const NEAR = { hot: 0.3, cold: 0.03, keep: 0.15 }; // close to the plan before: cooler, and every thing that moves has its price

/** One rule as {add(t, p), take(t, p)}: each changes its counts and answers how much more is broken now. */
function counting(cells, cost, touched) {
  const n = new Int32Array(cells);
  const by = (d) => (t, p) => { let sum = 0; for (const c of touched(t, p)) { sum -= cost(n[c]); n[c] += d; sum += cost(n[c]); } return sum; };
  return { add: by(1), take: by(-1) };
}
const NONE = [];
function ruleOf(r, m) {
  const { things, places, dims } = m, who = ids(), keys = things.map((t) => [...new Set(keysOf(r, t))].map(who.of));
  const dim = r.by && dims.find((d) => d.name === r.by), day = dim && places.map((p) => dim.values.indexOf(p[r.by])), T = things.length;
  const table = (f) => { const v = new Uint8Array(T * places.length); things.forEach((t, i) => places.forEach((p, j) => { v[i * places.length + j] = f(t, p) ? 1 : 0; })); return (t, p) => v[t * places.length + p]; };
  if (r.after) {
    const D = dim.values.length, first = table((t, p) => meets(t, p, r.after)), then = table((t, p) => meets(t, p, r.never)), A = new Int32Array(who.size * (D + 1)), B = new Int32Array(who.size * (D + 1));
    const by = (d) => (t, p) => { let sum = 0; const x = day[p]; for (const k of keys[t]) { const i = k * (D + 1) + x; if (first(t, p)) { A[i] += d; sum += d * (x + 1 < D ? B[i + 1] : 0); } if (then(t, p)) { B[i] += d; sum += d * (x ? A[i - 1] : 0); } } return sum; };
    return { add: by(1), take: by(-1) };
  }
  if (r.only || r.never) { const bad = table((t, p) => concerned(r, t, p) && ((r.only && !meets(t, p, r.only)) || (r.never && meets(t, p, r.never)))); return { add: bad, take: (t, p) => -bad(t, p) }; }
  if (r.free !== undefined || r.row !== undefined) {
    const D = dim.values.length, on = table((t, p) => concerned(r, t, p)), n = new Int32Array(who.size * D), blocks = r.free !== undefined ? blocksOf(r, dim) : null, least = r.least ?? 1;
    const cost = (k) => {
      const at = (d) => n[k * D + d]; let sum = 0;
      if (blocks) { const all = blocks.map((b) => b.reduce((s, d) => s + at(d), 0)).sort((a, b) => a - b); for (let i = 0; i < least; i++) sum += all[i] ?? 1; return sum; }
      for (let d = 0, run = 0; d < D; d++) { run = at(d) ? run + 1 : 0; if (run > r.row) sum++; } return sum;
    };
    const by = (s) => (t, p) => { if (!on(t, p)) return 0; let sum = 0; for (const k of keys[t]) { sum -= cost(k); n[k * D + day[p]] += s; sum += cost(k); } return sum; };
    const start = blocks && blocks.length < least ? who.size * (least - blocks.length) : 0;
    return { add: by(1), take: by(-1), start };
  }
  const ins = [r.in ?? (r.together || r.apart ? dims.map((d) => d.name) : [])].flat(), cell = ids(), where = places.map((p) => cell.of(ins.map((d) => p[d]).join("\n")));
  if (r.together || r.apart) {
    const pairs = pairsOf(r.together ?? r.apart, Boolean(r.apart)), C = cell.size, n = new Int32Array(pairs.length * 2 * C);
    pairs.flat().forEach((x) => { if (!things.some((t) => named(t, x))) throw new Error(`“${x}” is not in put`); });
    const sides = things.map((t) => pairs.flatMap(([a, b], i) => [named(t, a) ? 2 * i : -1, named(t, b) ? 2 * i + 1 : -1]).filter((x) => x >= 0)), cost = r.apart ? (a, b) => Math.min(a, b) : (a, b) => Math.abs(a - b) / 2;
    const by = (d) => (t, p) => { let sum = 0; for (const s of sides[t]) { const i = s * C + where[p], j = (s ^ 1) * C + where[p]; sum -= cost(n[i], n[j]); n[i] += d; sum += cost(n[i], n[j]); } return sum; };
    return { add: by(1), take: by(-1) };
  }
  const C = cell.size, on = table((t, p) => concerned(r, t, p)), most = r.most ?? Infinity, least = r.least ?? 0, hit = keys.map((ks) => ks.map(() => 0));
  return { ...counting(who.size * C, (v) => (v > most ? v - most : v < least ? least - v : 0), (t, p) => { if (!on(t, p)) return NONE; const h = hit[t]; keys[t].forEach((k, i) => { h[i] = k * C + where[p]; }); return h; }), start: least * who.size * C };
}

function boardOf(m, old) {
  const P = m.places.length, parts = m.rules.map((r) => ruleOf(r, m));
  parts.push({ ...counting(P, (v) => (v > m.holds ? v - m.holds : m.filled ? m.holds - v : 0), (t, p) => [p]), start: m.filled ? P * m.holds : 0 });
  if (m.filled) { const lo = m.things.map((t) => t.least ?? 0), hi = m.things.map((t) => t.most ?? Infinity), n = new Int32Array(lo.length); const by = (d) => (t) => { const c = (v) => (v > hi[t] ? v - hi[t] : v < lo[t] ? lo[t] - v : 0), was = c(n[t]); n[t] += d; return c(n[t]) - was; }; parts.push({ add: by(1), take: by(-1), start: lo.reduce((a, b) => a + b, 0) }); }
  // What was in the plan before stays where it can: a change moves as little as possible.
  const home = old && new Map(), now = new Map(); if (old) for (const x of old) home.set(x.thing * P + x.place, (home.get(x.thing * P + x.place) ?? 0) + 1);
  const moved = (d) => (t, p) => { if (!home) return 0; const k = t * P + p, was = now.get(k) ?? 0, h = home.get(k) ?? 0; now.set(k, was + d); return Math.min(was, h) - Math.min(was + d, h); };
  const all = (f) => (t, p) => { let s = 0; for (const x of parts) s += x[f](t, p); return s; };
  return { add: all("add"), take: all("take"), stay: moved(1), leave: moved(-1), start: parts.reduce((s, x) => s + (x.start ?? 0), 0) };
}

/** Same numbers each time: the same request gives the same plan. */
const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** { plan: [{thing, place}], left: how much is still broken, moved, ms }. `old`: the plan to stay close to. */
export async function solve(m, { old = null, limitMs = 6000, seed = 7, signal } = {}) {
  const t0 = performance.now(), rnd = dice(seed), any = (n) => Math.floor(rnd() * n), P = m.places.length, T = m.things.length, N = m.units;
  const units = m.filled ? null : m.things.flatMap((t, i) => Array(t.least ?? 1).fill(i));
  let best = null;
  const better = (hard, far, th, pl) => { if (!best || hard < best.left || (hard === best.left && far < best.moved)) best = { left: hard, moved: far, plan: th.map((t, i) => ({ thing: t, place: pl[i] })) }; };
  const was = new Map(); for (const x of old ?? []) { const k = m.filled ? x.place : x.thing; was.set(k, [...(was.get(k) ?? []), m.filled ? x.thing : x.place]); }
  const back = (k) => { const l = old && rnd() < 0.3 ? was.get(k) : null; return l ? l[any(l.length)] : -1; }; // now and then straight back to where it was
  for (let round = 0; ; round++) {
    const b = boardOf(m, old), th = new Array(N), pl = new Array(N); let hard = b.start, far = old ? N : 0;
    if (m.filled) { const had = new Map(); for (const x of old ?? []) had.set(x.place, [...(had.get(x.place) ?? []), x.thing]); for (let i = 0; i < N; i++) { pl[i] = Math.floor(i / m.holds); th[i] = had.get(pl[i])?.shift() ?? any(T); } }
    else { const had = new Map(); for (const x of old ?? []) had.set(x.thing, [...(had.get(x.thing) ?? []), x.place]); for (let i = 0; i < N; i++) { th[i] = units[i]; pl[i] = had.get(th[i])?.shift() ?? any(P); } }
    const add = (t, p) => { const d = b.add(t, p); far += b.stay(t, p); hard += d; return d; }, take = (t, p) => { const d = b.take(t, p); far += b.leave(t, p); hard += d; return d; };
    for (let i = 0; i < N; i++) add(th[i], pl[i]);
    better(hard, far, th, pl);
    const near = old && (round < 3 || best?.left < 1e-9), hot = near ? NEAR.hot : HOT, cold = near ? NEAR.cold : COLD, keep = old ? NEAR.keep : 0;
    for (let k = 0; k < ROUND * (1 + Math.min(round, 4)); k++) {
      if (hard < 1e-9 && !old) break;
      if (k % BREATH === 0) {
        await new Promise((go) => { setImmediate(go); });
        if (signal?.aborted) throw new Error("stopped");
        const t = performance.now(); if (best.left < 1e-9 && t - t0 > POLISH_MS) break;
        if (t - t0 > limitMs) return { ...best, ms: Math.round(t - t0) };
      }
      const heat = hot * (cold / hot) ** ((k % ROUND) / ROUND), i = any(N), t = th[i], p = pl[i], h0 = hard, f0 = far;
      const gone = take(t, p);
      if (gone > -1e-9 && rnd() > 0.35) { add(t, p); hard = h0; far = f0; continue; } // nothing broken here: rather look elsewhere
      let j = -1, t2 = t, p2 = p;
      if (rnd() < 0.5) { j = any(N); if (j === i) j = -1; }
      if (j >= 0) { take(th[j], pl[j]); if (m.filled) { t2 = th[j]; add(t, pl[j]); } else { p2 = pl[j]; add(th[j], p); } } else { const h = back(m.filled ? p : t); if (m.filled) t2 = h >= 0 ? h : any(T); else p2 = h >= 0 ? h : any(P); }
      add(t2, p2);
      const worse = hard - h0 + keep * (far - f0);
      if (worse <= 1e-9 || rnd() < Math.exp(-worse / heat)) {
        if (j >= 0) { if (m.filled) th[j] = t; else pl[j] = p; } th[i] = t2; pl[i] = p2;
        if (hard < best.left - 1e-9 || (hard <= best.left + 1e-9 && far < best.moved)) better(hard, far, th, pl);
      } else {
        take(t2, p2); if (j >= 0) { if (m.filled) { take(t, pl[j]); add(th[j], pl[j]); } else { take(th[j], p); add(th[j], pl[j]); } } add(t, p); hard = h0; far = f0;
      }
    }
    if (best.left < 1e-9 && (!old || !best.moved || performance.now() - t0 > POLISH_MS)) return { ...best, left: 0, ms: Math.round(performance.now() - t0) };
  }
}
