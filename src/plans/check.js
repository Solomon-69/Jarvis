// Looks at a finished plan from the outside and counts every rule anew, in the plain way. It shares no counting with solve.js on purpose: a plan is told as
// right only when this says so too.
import { blocksOf, concerned, keysOf, meets, named, pairsOf } from "./model.js";

const say = (o) => Object.values(o).join(" ");

/** What is broken, in words; [] when the plan keeps everything. `plan`: [{thing, place}] as positions in the model. */
export function broken(model, plan) {
  const { things, places, dims, holds, filled } = model, put = plan.map((p) => ({ thing: things[p.thing], place: places[p.place], p: p.place, t: p.thing })), out = [];
  const count = (items, key) => { const m = new Map(); for (const x of items) for (const k of [key(x)].flat()) m.set(k, (m.get(k) ?? 0) + 1); return m; };
  const inSlot = count(put, (x) => x.p), ofThing = count(put, (x) => x.t);
  places.forEach((s, i) => { const n = inSlot.get(i) ?? 0; if (n > holds || (filled && n < holds)) out.push(`${say(s)} has ${n} instead of ${holds}`); });
  things.forEach((t, i) => { const n = ofThing.get(i) ?? 0, least = t.least ?? (filled ? 0 : 1), most = t.most ?? (filled ? Infinity : 1); if (n < least || n > most) out.push(`${say(t.fields)} is there ${n} times`); });
  model.rules.forEach((r, i) => {
    const wrong = (s) => out.push(`rule ${i + 1}: ${s}`), who = [...new Set(things.flatMap((t) => keysOf(r, t)))], mine = (k) => put.filter((x) => keysOf(r, x.thing).includes(k));
    if (r.after) {
      const at = dims.find((d) => d.name === r.by).values;
      for (const k of who) for (const a of mine(k)) if (meets(a.thing, a.place, r.after)) for (const b of mine(k)) if (at.indexOf(b.place[r.by]) === at.indexOf(a.place[r.by]) + 1 && meets(b.thing, b.place, r.never)) wrong(`${k} has ${say(a.place)}, then ${say(b.place)}`);
    } else if (r.only || r.never) {
      for (const x of put) if (concerned(r, x.thing, x.place) && ((r.only && !meets(x.thing, x.place, r.only)) || (r.never && meets(x.thing, x.place, r.never)))) wrong(`${say(x.thing.fields)} is at ${say(x.place)}`);
    } else if (r.free !== undefined) {
      const dim = dims.find((d) => d.name === r.by), blocks = blocksOf(r, dim);
      for (const k of who) { const busy = new Set(mine(k).filter((x) => concerned(r, x.thing, x.place)).map((x) => dim.values.indexOf(x.place[r.by]))), n = blocks.filter((b) => b.every((d) => !busy.has(d))).length; if (n < (r.least ?? 1)) wrong(`${k} has ${n} free`); }
    } else if (r.row !== undefined) {
      const dim = dims.find((d) => d.name === r.by);
      for (const k of who) { const busy = new Set(mine(k).filter((x) => concerned(r, x.thing, x.place)).map((x) => x.place[r.by])); let n = 0; for (const v of dim.values) { n = busy.has(v) ? n + 1 : 0; if (n === r.row + 1) wrong(`${k} has more than ${r.row} in a row up to ${v}`); } }
    } else if (r.together || r.apart) {
      const at = (name) => new Set(put.filter((x) => named(x.thing, name)).map((x) => (r.in ? [r.in].flat() : dims.map((d) => d.name)).map((d) => x.place[d]).join(" ")));
      for (const [a, b] of pairsOf(r.together ?? r.apart, Boolean(r.apart))) { const A = at(a), B = at(b), same = [...A].filter((v) => B.has(v)).length; if (r.apart ? same : same < Math.max(A.size, B.size)) wrong(`${a} and ${b} are ${r.apart ? "at the same place" : "not together"}`); }
    } else {
      const ins = [r.in ?? []].flat(), cells = [...new Set(places.map((s) => ins.map((d) => s[d]).join(" ")))];
      const n = count(put.filter((x) => concerned(r, x.thing, x.place)), (x) => keysOf(r, x.thing).map((k) => `${k}\n${ins.map((d) => x.place[d]).join(" ")}`));
      for (const k of who) for (const c of cells) { const v = n.get(`${k}\n${c}`) ?? 0; if (v > (r.most ?? Infinity) || v < (r.least ?? 0)) wrong(`${[k, c].filter(Boolean).join(", ")}: ${v}`); }
    }
  });
  return out;
}
