// Onshape's official connection for programs. The two keys are the person's own (Onshape: My account, Developer, Create new API key) and stay on
// this Mac, where the keys of the brains are. A model takes about eight calls, a change four; a free account has 2,500 a year.
import { savedKey } from "../provider-keys.js";
import { featureScript } from "./script.js";
import { sizeOf } from "./shapes.js";

const BASE = "https://cad.onshape.com/api/v10", LIMIT_MS = 15_000, NEAR_MM = 0.05;
export const DOCUMENT = (d, w, e) => `https://cad.onshape.com/documents/${d}/w/${w}/e/${e}`;

/** "access:secret", or null. */
export const savedKeys = () => savedKey("onshape") || null;

export class Onshape {
  constructor({ keys, fetch: get = fetch, now = Date.now }) { Object.assign(this, { auth: `Basic ${Buffer.from(keys).toString("base64")}`, get, now }); this.calls = 0; }

  async api(method, path, body) {
    const r = await this.get(BASE + path, { method, headers: { authorization: this.auth, accept: "application/json;charset=UTF-8; qs=0.09", ...(body && { "content-type": "application/json" }) }, ...(body && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(LIMIT_MS) });
    this.calls += 1;
    if (r.ok) return r.json().catch(() => ({}));
    const why = { 401: "Onshape does not know these keys any more", 402: "the calls of this year are used up", 403: "Onshape does not allow that with this account", 429: "Onshape asks to wait a moment" }[r.status];
    throw new Error(why ?? `Onshape said ${r.status}: ${(await r.text().catch(() => "")).slice(0, 160)}`);
  }

  /** Builds a plan in a new document, or puts it in the place of the one in `at` (what an earlier build returned). */
  async build(plan, at = null) {
    const t0 = this.now(), here = at ?? await this.place(plan.name), base = `/d/${here.did}/w/${here.wid}`;
    await this.api("POST", `/featurestudios${base}/e/${here.script}`, { btType: "BTFeatureStudioContents-2239", contents: featureScript(plan, here.header) });
    const specs = await this.api("GET", `/featurestudios${base}/e/${here.script}/featurespecs`);
    if (!specs.featureSpecs?.length) throw new Error("Onshape could not read the plan of the model");
    const feature = { btType: "BTMFeature-134", namespace: `e${here.script}::m${specs.sourceMicroversion}`, name: plan.name, featureType: "jarvisModel", suppressed: false, parameters: [], subFeatures: [], returnAfterSubfeatures: false, ...(here.feature && { featureId: here.feature }) };
    const made = await this.api("POST", `/partstudios${base}/e/${here.studio}/features${here.feature ? `/featureid/${encodeURIComponent(here.feature)}` : ""}`, { btType: "BTFeatureDefinitionCall-1406", feature });
    const state = made.featureState?.featureStatus ?? made.featureState?.message?.featureStatus;
    if (state && state !== "OK" && state !== "INFO") throw new Error(`Onshape could not build the model (${String(state).toLowerCase()})`);
    const off = await this.compare(plan, base, here.studio);
    return { ...here, feature: made.feature?.featureId ?? made.feature?.message?.featureId ?? here.feature, ms: this.now() - t0, off, url: DOCUMENT(here.did, here.wid, here.studio) };
  }

  /** A new document with a place for the parts and one for the script. */
  async place(name) {
    const doc = await this.api("POST", "/documents", { name: `Jarvis: ${name}`, isPublic: true }), did = doc.id, wid = doc.defaultWorkspace?.id; // a free account has public documents only
    const [parts, script] = await Promise.all([this.api("GET", `/documents/d/${did}/w/${wid}/elements`), this.api("POST", `/featurestudios/d/${did}/w/${wid}`, { name: "Jarvis script" })]);
    const studio = parts.find((e) => /PARTSTUDIO/i.test(e.elementType ?? e.type ?? ""))?.id, text = (await this.api("GET", `/featurestudios/d/${did}/w/${wid}/e/${script.id}`)).contents ?? "";
    const header = /^\s*FeatureScript \d+;[\s\S]*?import\([^)]*\);/.exec(text)?.[0].trim(); // the version of the language, as Onshape writes it itself
    if (!studio || !header) throw new Error("the new document came out different than expected");
    return { did, wid, studio, script: script.id, header };
  }

  /** What differs between the plan and the parts that are really there; "" when every size is right. */
  async compare(plan, base, studio) {
    const all = await this.api("GET", `/partstudios${base}/e/${studio}/boundingboxes`), want = sizeOf(plan), parts = plan.bodies.length;
    const list = await this.api("GET", `/parts${base}/e/${studio}`), n = Array.isArray(list) ? list.length : 0;
    if (n !== parts) return `${n} parts instead of ${parts}`;
    const got = [all.highX - all.lowX, all.highY - all.lowY, all.highZ - all.lowZ].map((m) => m * 1000), reach = whole(plan, want);
    return got.every((v, i) => Math.abs(v - reach[i]) < NEAR_MM) ? "" : `it measures ${got.map((v) => v.toFixed(1)).join(" by ")} instead of ${reach.map((v) => v.toFixed(1)).join(" by ")} mm`;
  }
}

/** The size of everything together: all bodies as one. */
const whole = (plan, want) => (want.length === 1 ? want[0].size : sizeOf({ bodies: [{ name: "all", add: plan.bodies.flatMap((b) => b.add) }] })[0].size);
