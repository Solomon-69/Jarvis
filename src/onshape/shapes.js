// Ordinary objects as plans: sizes in millimetres in, solid pieces out. A plan is { name, bodies: [{ name, add: [op], cut: [op] }] }; an op is
//   { box: [x, y, z, length, width, height], round }          corner and size; `round`: radius of its upright edges
//   { rod: [x, y, z, radius, height], axis }                  a cylinder from its foot, along "z" (or "x", "y")
//   { prism: [[a, b], …], plane: "xy" | "xz" | "yz", from, to } an outline, pulled from `from` to `to` along the third axis
// The whole model is planned before anything is built, so that it can be checked first (sizeOf) and is built in one go (script.js).
const need = (ok, words) => { if (!ok) throw new Error(words); };

/** What each shape can be given, with its ordinary size. `tall`, `wide`, `long`: the size that "taller", "wider", "longer" change. */
export const SHAPES = {
  box: { names: /\bbox(?: with (?:a |its )?lid)?\b/, sizes: { length: 100, width: 60, height: 40, wall: 2, lid: 1 }, tall: "height", wide: "width", long: "length", order: ["length", "width", "height"] },
  mug: { names: /\b(?:mug|cup)\b/, sizes: { diameter: 80, height: 95, wall: 3.5 }, tall: "height", wide: "diameter", order: ["diameter", "height"] },
  "phone stand": { names: /\bphone (?:stand|holder|dock)\b/, sizes: { width: 80, height: 100, depth: 85, slot: 13, thickness: 6 }, tall: "height", wide: "width", long: "depth", order: ["width", "height", "depth"] },
  "shelf bracket": { names: /\b(?:shelf |wall )?bracket\b/, sizes: { depth: 120, height: 120, width: 30, thickness: 5, hole: 5 }, tall: "height", wide: "width", long: "depth", order: ["depth", "height", "width"] },
  gear: { names: /\b(?:gear|cog(?:wheel)?)\b/, sizes: { teeth: 20, module: 2, thickness: 8, bore: 6 }, tall: "thickness", wide: "module", order: ["thickness"] },
  plate: { names: /\b(?:plate|panel|sheet)\b/, sizes: { length: 100, width: 60, thickness: 5, hole: 0 }, tall: "thickness", wide: "width", long: "length", order: ["length", "width", "thickness"] },
  cylinder: { names: /\b(?:cylinder|rod|disc|disk)\b/, sizes: { diameter: 40, height: 60 }, tall: "height", wide: "diameter", order: ["diameter", "height"] },
  tube: { names: /\b(?:tube|pipe|ring)\b/, sizes: { diameter: 40, height: 60, wall: 3 }, tall: "height", wide: "diameter", order: ["diameter", "height"] },
  cube: { names: /\bcube\b/, sizes: { side: 30 }, tall: "side", wide: "side", long: "side", order: ["side"] },
};

const MAKE = {
  box({ length: l, width: w, height: h, wall: t, lid }) {
    need(Math.min(l, w) > 4 * t && h > 2 * t, "the walls are too thick for that box");
    const r = Math.min(4, w / 6), gap = 0.2, lip = Math.min(4, h / 4);
    const bodies = [{ name: "Box", add: [{ box: [0, 0, 0, l, w, h], round: r }], cut: [{ box: [t, t, t, l - 2 * t, w - 2 * t, h], round: Math.max(0.5, r - t) }] }];
    // The lid lies beside the box, upside down: ready to print, with a lip that goes inside.
    if (lid) bodies.push({ name: "Lid", add: [{ box: [0, w + 10, 0, l, w, t], round: r }, { box: [t + gap, w + 10 + t + gap, t, l - 2 * (t + gap), w - 2 * (t + gap), lip], round: Math.max(0.5, r - t) }], cut: [{ box: [2 * t + gap, w + 10 + 2 * t + gap, t, l - 4 * t - 2 * gap, w - 4 * t - 2 * gap, lip + 1] }] });
    return bodies;
  },
  mug({ diameter: d, height: h, wall: t }) {
    need(d > 6 * t && h > 4 * t, "the walls are too thick for that mug");
    const r = d / 2, tall = h * 0.62, out = Math.min(d * 0.42, tall * 0.62), thick = Math.max(7, t * 2.2), mid = h * 0.52, steps = 28;
    const half = (a, b) => Array.from({ length: steps + 1 }, (_, i) => { const p = -Math.PI / 2 + (Math.PI * i) / steps; return [r - t / 2 + a * Math.cos(p), mid + b * Math.sin(p)]; });
    return [{ name: "Mug", add: [{ rod: [0, 0, 0, r, h] }, { prism: [...half(out + t / 2, tall / 2), ...half(out + t / 2 - thick, tall / 2 - thick).reverse()], plane: "xz", from: -thick / 2, to: thick / 2 }], cut: [{ rod: [0, 0, t, r - t, h] }] }];
  },
  "phone stand"({ width: w, height: h, depth: d, slot, thickness: t }) {
    need(d > 3 * t + slot && h > 4 * t, "that phone stand is too small for its slot");
    const lean = Math.tan((18 * Math.PI) / 180), foot = d * 0.3, top = foot + slot + (h - t) * lean, x = Math.min(top, d - t);
    // From the side: a foot plate, a small hook in front of the slot, and a back that leans.
    return [{ name: "Phone stand", add: [{ prism: [[0, 0], [d, 0], [d, t], [foot + slot + t * 1.6, t], [x + t, h], [x, h], [foot + slot, t], [foot, t], [foot, t + 12], [foot - t, t + 12], [foot - t, t], [0, t]], plane: "yz", from: 0, to: w }], cut: [{ box: [w / 2 - 7, -1, t, 14, foot + 1, 14] }] }];
  },
  "shelf bracket"({ depth: d, height: h, width: w, thickness: t, hole }) {
    need(Math.min(d, h) > 5 * t && w > hole + 6, "that bracket is too small for its holes");
    const rib = Math.max(4, w / 6), holes = [];
    for (const at of [0.3, 0.8]) for (const y of w >= 40 ? [w * 0.2, w * 0.8] : [w * 0.2]) holes.push({ rod: [t + (d - t) * at, y, -1, hole / 2, t + 2], axis: "z" }, { rod: [-1, y, t + (h - t) * at, hole / 2, t + 2], axis: "x" });
    return [{ name: "Bracket", add: [{ box: [0, 0, 0, d, w, t] }, { box: [0, 0, 0, t, w, h] }, { prism: [[t / 2, t / 2], [d * 0.85, t / 2], [d * 0.85, t], [t, h * 0.85], [t / 2, h * 0.85]], plane: "xz", from: w / 2 - rib / 2, to: w / 2 + rib / 2 }], cut: holes }];
  },
  gear({ teeth: n, module: m, thickness: b, bore }) {
    need(Number.isInteger(n) && n >= 8 && n <= 200, "a gear needs 8 to 200 teeth");
    const pitch = (n * m) / 2, base = pitch * Math.cos(Math.PI / 9), tip = pitch + m, root = pitch - 1.25 * m, inv = (r) => { const c = Math.sqrt(Math.max(0, (r / base) ** 2 - 1)); return c - Math.atan(c); };
    need(bore / 2 < root - m, "the hole is too large for that gear");
    const half = Math.PI / (2 * n) + inv(pitch), from = Math.max(base, root), flank = Array.from({ length: 7 }, (_, i) => { const r = from + ((tip - from) * i) / 6; return [r, half - inv(r)]; }), points = [];
    for (let k = 0; k < n; k++) { const mid = (2 * Math.PI * k) / n, put = ([r, a], side) => points.push([r * Math.cos(mid + side * a), r * Math.sin(mid + side * a)]); if (root < from) put([root, flank[0][1]], -1); for (const p of flank) put(p, -1); for (const p of [...flank].reverse()) put(p, 1); if (root < from) put([root, flank[0][1]], 1); }
    return [{ name: "Gear", add: [{ prism: points, plane: "xy", from: 0, to: b }], cut: bore ? [{ rod: [0, 0, -1, bore / 2, b + 2] }] : [] }];
  },
  plate: ({ length: l, width: w, thickness: t, hole }) => [{ name: "Plate", add: [{ box: [0, 0, 0, l, w, t] }], cut: hole ? [8, l - 8].flatMap((x) => [8, w - 8].map((y) => ({ rod: [x, y, -1, hole / 2, t + 2] }))) : [] }],
  cylinder: ({ diameter: d, height: h }) => [{ name: "Cylinder", add: [{ rod: [0, 0, 0, d / 2, h] }], cut: [] }],
  tube({ diameter: d, height: h, wall: t }) { need(d > 2 * t, "the wall is too thick for that tube"); return [{ name: "Tube", add: [{ rod: [0, 0, 0, d / 2, h] }], cut: [{ rod: [0, 0, -1, d / 2 - t, h + 2] }] }]; },
  cube: ({ side: s }) => [{ name: "Cube", add: [{ box: [0, 0, 0, s, s, s] }], cut: [] }],
};

/** The plan of a shape. `sizes`: what was asked for; the rest is ordinary. */
export function planShape(shape, sizes = {}) {
  const kind = SHAPES[shape];
  need(kind, `there is no shape called ${shape}`);
  const all = { ...kind.sizes, ...sizes };
  for (const [k, v] of Object.entries(all)) need(Number.isFinite(v) && v >= 0 && v <= 5000, `${k} has no usable size`);
  return { name: shape[0].toUpperCase() + shape.slice(1), shape, sizes: all, bodies: MAKE[shape](all) };
}

const AXES = { xy: [0, 1, 2], xz: [0, 2, 1], yz: [1, 2, 0] };
function reach(op) {
  if (op.box) return op.box.slice(0, 3).map((v, i) => [v, v + op.box[i + 3]]);
  if (op.rod) { const [x, y, z, r, h] = op.rod, at = [x, y, z], up = { x: 0, y: 1, z: 2 }[op.axis ?? "z"]; return at.map((v, i) => (i === up ? [v, v + h] : [v - r, v + r])); }
  const [a, b, c] = AXES[op.plane], out = []; const span = (k) => [Math.min(...op.prism.map((p) => p[k])), Math.max(...op.prism.map((p) => p[k]))];
  out[a] = span(0); out[b] = span(1); out[c] = [op.from, op.to]; return out;
}
/** How large each body will be: { name, size: [x, y, z] } in millimetres. What Onshape built is compared with this. */
export const sizeOf = (plan) => plan.bodies.map(({ name, add }) => { const all = add.map(reach); return { name, size: [0, 1, 2].map((i) => +(Math.max(...all.map((r) => r[i][1])) - Math.min(...all.map((r) => r[i][0]))).toFixed(3)) }; });
