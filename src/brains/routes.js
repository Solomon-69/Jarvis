// HTTP routes of the brains on this Mac, for the welcome pages and Settings > Model:
//   GET  /brains                          suggested and own models, their state and download progress
//   GET  /brains/search?q=                models on Hugging Face; /brains/files?repo= the sizes of one of them
//   POST /brains/{install,cancel,remove,use}  {id}      use loads the model and makes it the brain
//   POST /brains/add {repo, file}         downloads a found file as a model of the user's own
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { PROVIDER } from "./brains.js";

const json = (res, code, v) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const s = Buffer.concat(chunks).toString("utf8");
  return s ? JSON.parse(s) : {};
}

/** The provider entry of the model in use; its server is the engine's. */
export const providerFor = (brains, id) => ({ name: PROVIDER, baseUrl: brains.engine.url, model: brains.entry(id)?.name ?? id, brain: id, convention: "norm1000", stream: true, agentExtraBody: { temperature: 0.2 } });

/** Writes the picked model into config.json as a provider and as the planner; the next task reads it (agent/settings.js). */
export function savePick(rt, brains, id) {
  const file = rt.cfg.file;
  let cfg = {};
  if (file && existsSync(file)) cfg = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const entry = providerFor(brains, id);
  const providers = [...(cfg.providers?.length ? cfg.providers : rt.cfg.providers ?? []).filter((p) => p.name !== PROVIDER), entry];
  const next = { ...cfg, providers, agent: { ...(cfg.agent ?? {}), provider: PROVIDER, decider: "local", claudeHidden: false, hiddenAgent: undefined } };
  rt.cfg.providers = providers;
  rt.cfg.agent = next.agent;
  if (!file) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

/** The model the config names, when it is one of these and the planner. */
export function pickedBrain(rt) {
  const a = rt.cfg.agent ?? {};
  return a.provider === PROVIDER && !a.claudeHidden && !a.hiddenAgent ? rt.cfg.providers?.find((p) => p.name === PROVIDER)?.brain ?? null : null;
}

/**
 * The free model of this Mac stands in while the person's plan is used up (channel/hidden.js spent). Nothing is written to the settings:
 * their own choice comes back with the plan. has(): is one downloaded? start() loads it, end() gives its memory back.
 */
export function standIn(rt, runs, brains) {
  const own = () => rt.cfg.providers?.find((p) => p.name === PROVIDER)?.brain, ready = () => brains.list().models.filter((m) => m.installed).map((m) => m.id);
  const pick = () => { const ids = ready(); return ids.includes(own()) ? own() : ids[0] ?? null; };
  let on = false;
  return {
    has: () => !!pick(),
    get on() { return on; },
    async start() {
      const id = pick();
      if (!id || on) return;
      on = true;
      const list = rt.cfg.providers ?? [], known = list.some((p) => p.name === PROVIDER);
      if (!known) rt.cfg.providers = [...list, providerFor(brains, id)];
      rt.cfg.agent = { ...(rt.cfg.agent ?? {}), provider: PROVIDER };
      try {
        await brains.use(id);
        rt.cfg.providers = [...(rt.cfg.providers ?? []).filter((p) => p.name !== PROVIDER), providerFor(brains, id)];
        rt.cfg.agent = { ...(rt.cfg.agent ?? {}), provider: PROVIDER };
        await runs.warm({ up: true });
      } catch (e) { on = false; rt.log?.(`the free model did not start: ${e.message}`); }
    },
    end() { if (!on) return; on = false; brains.engine.stop(); },
  };
}

export async function brainsRoute(req, res, url, brains, { rt, runs }) {
  if (req.headers.origin) return json(res, 403, { error: "browser requests are not accepted" });
  try {
    if (req.method === "GET") {
      if (url.pathname === "/brains") return json(res, 200, brains.list());
      if (url.pathname === "/brains/search") return json(res, 200, { models: await brains.search(url.searchParams.get("q") ?? "") });
      if (url.pathname === "/brains/files") return json(res, 200, await brains.files(url.searchParams.get("repo")));
      return json(res, 404, { error: "not found" });
    }
    if (req.method !== "POST" || !/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return json(res, 405, { error: "method not allowed" });
    const b = await readJson(req);
    switch (url.pathname) {
      case "/brains/install": brains.install(b.id); break;
      case "/brains/cancel": brains.cancel(b.id); break;
      case "/brains/remove": brains.remove(b.id); break;
      case "/brains/add": await brains.add(b.repo, b.file); break;
      case "/brains/use":
        await brains.use(b.id);
        savePick(rt, brains, b.id);
        runs.agents?.sync();
        await runs.warm({ up: true });
        break;
      default: return json(res, 404, { error: "not found" });
    }
    return json(res, 200, brains.list());
  } catch (e) { return json(res, 400, { error: e.message }); }
}
