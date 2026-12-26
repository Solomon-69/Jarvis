// The tool behind "make a mug in Onshape" and "make it 2 centimetres taller". It plans the whole model, builds it in one go, measures what is
// there, and shows it. The first time it says that anybody can see the documents of a free account.
import { readKeys, writeKeys } from "../provider-keys.js";
import { platform } from "../platform/index.js";
import { Onshape, savedKeys } from "./client.js";
import { planShape, SHAPES, sizeOf } from "./shapes.js";
import { modelChanged, modelWanted } from "./words.js";

const KEPT_MS = 60 * 60_000;
const state = { last: null, told: false, client: null };
const cm = (v) => `${+(v / 10).toFixed(2)}`;
export const NO_KEYS = "error: Onshape is not connected yet. Sign in at cad.onshape.com, open My account, Developer, create an API key, and paste both parts in Jarvis's Settings under Connections. A free account is enough; everybody can see its documents.";

export const ONSHAPE_HELP = "Builds a 3D model in Onshape in one go, or changes the one it built last, and checks its sizes. shape: one of " + Object.keys(SHAPES).join(", ") + "; sizes: millimetres by name (" + Object.entries(SHAPES).map(([k, v]) => `${k}: ${Object.keys(v.sizes).join(" ")}`).join("; ") + "). For any other object give name and bodies: [{name, add: [op], cut: [op]}], op = {box: [x,y,z,length,width,height], round} | {rod: [x,y,z,radius,height], axis} | {prism: [[a,b],…], plane: xy|xz|yz, from, to}. Plan the whole object first; the ops of `add` must touch.";
export const ONSHAPE_PROPERTIES = { shape: { type: "string" }, sizes: { type: "object" }, name: { type: "string" }, bodies: { type: "array", items: { type: "object" } }, change: { type: "boolean", description: "true: in place of the last model" } };
export const wantsOnshape = (text) => /\bon ?shape\b/i.test(String(text ?? "")) || (!!state.last && state.last.until > Date.now());

export async function runOnshape(args = {}, { keys = savedKeys, make = (k) => new Onshape({ keys: k }), open = platform.openApp, now = Date.now } = {}) {
  if (!state.client) { const k = await keys(); if (!k) return { text: NO_KEYS }; state.client = make(k); }
  let plan;
  try { plan = args.bodies ? ownPlan(args) : planShape(args.shape ?? state.last?.plan.shape, args.sizes); } catch (e) { return { text: `error: ${e.message}` }; }
  const from = now(), again = args.change && state.last ? state.last.at : null;
  let built;
  try { built = await state.client.build(plan, again); } catch (e) { if (/keys/.test(e.message)) state.client = null; return { text: `error: ${e.message}` }; }
  state.last = { plan, at: built, until: now() + KEPT_MS };
  if (!again) await open("browser", { url: built.url }).catch(() => {});
  if (built.off) return { text: `error: the model is there, but ${built.off} (${built.url})` };
  const size = sizeOf(plan)[0].size, note = state.told ? "" : " Everybody can see the documents of a free Onshape account.";
  state.told = true;
  return { text: `ok: ${plan.name} ${again ? "changed" : "built"} in Onshape in ${((now() - from) / 1000).toFixed(1)} seconds: ${size.map(cm).join(" by ")} centimetres, measured.${note}`, url: built.url };
}

function ownPlan({ name = "Model", bodies }) {
  if (!Array.isArray(bodies) || !bodies.length || bodies.some((b) => !b?.add?.length)) throw new Error("bodies needs at least one body with something in `add`");
  const plan = { name: String(name).slice(0, 60), shape: null, sizes: {}, bodies: bodies.map((b, i) => ({ name: String(b.name ?? `Part ${i + 1}`), add: b.add, cut: b.cut ?? [] })) };
  if (sizeOf(plan).some((b) => b.size.some((v) => !(v > 0 && v < 5000)))) throw new Error("a body has no usable size");
  return plan;
}

/** The call for these words, with no model in between, or null. */
export function onshapeCall(said) {
  const fresh = modelWanted(said);
  if (fresh) return { name: "onshape_model", args: fresh };
  const last = state.last && state.last.until > Date.now() && state.last.plan.shape ? state.last.plan : null, sizes = last && modelChanged(said, last);
  return sizes ? { name: "onshape_model", args: { shape: last.shape, sizes, change: true } } : null;
}
/** Saves the two keys once Onshape has said yes to them. */
export async function connectOnshape({ access, secret } = {}, { make = (k) => new Onshape({ keys: k }), read = readKeys, write = writeKeys } = {}) {
  const a = String(access ?? "").trim(), b = String(secret ?? "").trim(), all = { ...read() };
  if (!a && !b) { delete all.onshape; write(all); state.client = null; return { connected: false }; }
  if (!a || !b || /\s|:/.test(a + b)) throw new Error("both parts of the key are needed");
  await make(`${a}:${b}`).api("GET", "/users/sessioninfo");
  write({ ...all, onshape: `${a}:${b}` });
  state.client = null;
  return { connected: true };
}
export const forgetModel = () => Object.assign(state, { last: null, told: false, client: null });
