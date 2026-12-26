// A plan (shapes.js) as one feature in FeatureScript, Onshape's own language: the whole model is built in one step on their side, and a person
// can open the text and change it there.
const mm = (v) => `${+Number(v).toFixed(4)}`, vec = (p) => `vector(${p.map(mm).join(", ")}) * millimeter`;
const PLANES = { xy: "plane(vector(0, 0, F) * millimeter, vector(0, 0, 1), vector(1, 0, 0))", xz: "plane(vector(0, F, 0) * millimeter, vector(0, -1, 0), vector(1, 0, 0))", yz: "plane(vector(F, 0, 0) * millimeter, vector(1, 0, 0), vector(0, 1, 0))" };
const UP = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

function piece(op, id) {
  if (op.box) {
    const [x, y, z, l, w, h] = op.box, r = Math.min(op.round ?? 0, l / 2 - 0.01, w / 2 - 0.01);
    return [`fCuboid(context, ${id}, { "corner1" : ${vec([x, y, z])}, "corner2" : ${vec([x + l, y + w, z + h])} });`,
      ...(r > 0.05 ? [`opFillet(context, ${id} + "round", { "entities" : qParallelEdges(qCreatedBy(${id}, EntityType.EDGE), vector(0, 0, 1)), "radius" : ${mm(r)} * millimeter });`] : [])];
  }
  if (op.rod) { const [x, y, z, r, h] = op.rod, up = UP[op.axis ?? "z"]; return [`fCylinder(context, ${id}, { "bottomCenter" : ${vec([x, y, z])}, "topCenter" : ${vec([x + up[0] * h, y + up[1] * h, z + up[2] * h])}, "radius" : ${mm(r)} * millimeter });`]; }
  // The xz plane looks towards minus y, so the outline is pulled backwards from its far side.
  const back = op.plane === "xz", foot = back ? op.to : op.from;
  return [`outline(context, ${id}, ${PLANES[op.plane].replace("F", mm(foot))}, [${[...op.prism, op.prism[0]].map(([a, b]) => `[${mm(a)}, ${mm(b)}]`).join(", ")}], ${mm(op.to - op.from)});`];
}

export function featureScript(plan, header) {
  const lines = [];
  plan.bodies.forEach((body, n) => {
    const ids = { add: [], cut: [] };
    for (const kind of ["add", "cut"]) (body[kind] ?? []).forEach((op, i) => { const id = `id + "${kind}${n}x${i}"`; ids[kind].push(id); lines.push(...piece(op, id)); });
    const solid = (id) => `qCreatedBy(${id}, EntityType.BODY)`;
    if (ids.add.length > 1) lines.push(`opBoolean(context, id + "join${n}", { "tools" : qUnion([${ids.add.map(solid).join(", ")}]), "operationType" : BooleanOperationType.UNION });`);
    if (ids.cut.length) lines.push(`opBoolean(context, id + "cut${n}", { "tools" : qUnion([${ids.cut.map(solid).join(", ")}]), "targets" : ${solid(ids.add[0])}, "operationType" : BooleanOperationType.SUBTRACTION });`);
    lines.push(`setProperty(context, { "entities" : ${solid(ids.add[0])}, "propertyType" : PropertyType.NAME, "value" : ${JSON.stringify(body.name)} });`);
  });
  const sizes = Object.entries(plan.sizes ?? {}).map(([k, v]) => `${k} ${v}`).join(", ");
  return `${header}

// ${plan.name}: ${sizes} (millimetres). Made by Jarvis.
function outline(context is Context, id is Id, on is Plane, points is array, depth is number)
{
    const sketch = newSketchOnPlane(context, id + "sketch", { "sketchPlane" : on });
    var line = [];
    for (var p in points) line = append(line, vector(p[0], p[1]) * millimeter);
    skPolyline(sketch, "line", { "points" : line });
    skSolve(sketch);
    opExtrude(context, id + "pull", { "entities" : qSketchRegion(id + "sketch"), "direction" : on.normal, "endBound" : BoundingType.BLIND, "endDepth" : depth * millimeter });
    opDeleteBodies(context, id + "tidy", { "entities" : qCreatedBy(id + "sketch", EntityType.BODY) });
}

annotation { "Feature Type Name" : ${JSON.stringify(plan.name)} }
export const jarvisModel = defineFeature(function(context is Context, id is Id, definition is map)
    precondition { }
    {
${lines.map((l) => `        ${l}`).join("\n")}
    });
`;
}
