// After a job: the way that did it is kept (routes.js), and an app worked in that has no map for its version yet is looked at while it
// is still open, and so is one where a named control was not there: its map is out of date. Neither holds the person up: the answer is already on the screen.
import { isBrowser } from "../agent/weblink.js";
import { hostIn } from "../fast/brief.js";
import { appMap, installed, learn, learnedHere } from "./apps.js";
import { infoOf } from "./bundles.js";
import { remember } from "./routes.js";

export async function afterRun(run, ok) {
  const x = run.rt.engine?.x, did = run.did ?? [];
  const missed = run.missed ?? new Set();
  if (!did.length && !missed.size || typeof x?.menus !== "function") return;
  const rows = [], ids = new Set();
  for (const d of did) {
    const id = await x.names?.resolve?.(d.app).catch(() => null) ?? d.app;
    const host = d.host ?? (isBrowser(d.app) || isBrowser(id) ? hostIn(run.latest.get(d.app) ?? "") : "");
    rows.push({ app: id, ...(host && { host }), steps: d.steps });
    ids.add(id);
  }
  const wrong = new Set();
  for (const app of missed) { const id = await x.names?.resolve?.(app).catch(() => null) ?? app; wrong.add(id); ids.add(id); }
  for (const id of ids) {
    const a = installed().map((i) => ({ ...i, ...infoOf(i.path) })).find((i) => i.id === id);
    if (!a || (!wrong.has(id) && learnedHere(id) && appMap(id)?.version === a.version)) continue;
    await run.rt.run(() => learn(x, a, run.rt.log), { app: id, reset: false, label: "Jarvis map" }).catch(() => {});
  }
  if (ok) remember(run.said.join(" "), rows, run.stages?.since?.() ?? 0);
}
