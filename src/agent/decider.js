// What decides the command bar's tasks and how the user switches it at once (GET/POST /agent/decider, the Agent
// menu in the command bar on macOS and Windows, typed switches in switch.js): the decider mode, the attached MCP
// agent, the Claude Code model and effort, the built-in planner model, its thinking level, and live video.
//
// A model picked here is pinned (agent.plannerPinned). Live video on (agent.realtime with a realtime provider as
// agent.provider, the same keys the config file uses) remembers the model it replaced in agent.beforeLive; off returns
// to it. A live service is offered only when config.json lists it: it is a paid service the user sets up themselves.
import { agentSettings, livePlanner, saveAgentSettings } from "./settings.js";
import { providersOf, readRoot } from "../providers.js";
import { writeAtomic } from "../provider-keys.js";
import { DOUBAO_MODEL } from "./doubao.js";
import { reasoningLevels, reasoningLevel, CLAUDE_MODELS, CLAUDE_EFFORTS, CODEX_EFFORTS, DEFAULT_CLAUDE_EFFORT, claudeModelId, claudeName } from "./reasoning.js";
import { isLocal } from "../status.js";

// Where a model runs, for the menu: local (a server on this computer), key (an API key the user gave: an official API
// or a relay), live (a live video service). The live video services this build knows, with their display names.
export const LIVE_SERVICES = [
  { name: "gemini-live", realtime: "gemini-live", model: "gemini-3.1-flash-live-preview", label: "Gemini Live", convention: "norm1000", stream: true },
  { name: "doubao-live", realtime: "doubao", model: DOUBAO_MODEL, label: "Doubao Seed-Realtime 1.0", convention: "norm1000", stream: true },
];
const liveLabel = (p) => LIVE_SERVICES.find((x) => x.realtime === p.realtime)?.label;

export const sourceOf = (p) => p.realtime ? "live" : isLocal(p) ? "local" : "key";

export function deciderInfo(runs) {
  const s = agentSettings(runs.rt);
  const all = runs.rt.cfg.providers ?? [];
  const providers = all.map((x) => ({
    name: x.name, model: x.model, kind: x.realtime ? "streaming" : isLocal(x) ? "local" : "hosted", source: sourceOf(x),
    ...(x.realtime && { label: liveLabel(x) ?? x.model }), levels: reasoningLevels(x), level: reasoningLevel(x, s) ?? "",
  }));
  const live = livePlanner(s, all);
  return {
    decider: s.decider ?? "auto",
    provider: runs.plannerName(s),
    realtime: !!live,
    live_provider: live ?? livePick(s, all) ?? "",
    claude_model: s.claudeModel ?? "",
    claude_effort: s.claudeEffort ?? DEFAULT_CLAUDE_EFFORT,
    claude_models: CLAUDE_MODELS,
    claude_efforts: CLAUDE_EFFORTS,
    delegating: runs.channel.delegates(s),
    bridges: runs.channel.bridgesInfo(),
    claude_name: claudeName(runs.claude?.answers ?? claudeModelId(s.claudeModel)), // the model that really answers, as people write it
    claude: runs.claude?.state ?? "off", // the hidden Claude Code session (src/channel/claude-hidden.js)
    codex_model: s.codexModel ?? "", // "" while Jarvis picks the quickest
    codex_effort: s.codexEffort ?? "low",
    codex_efforts: CODEX_EFFORTS,
    codex_name: runs.agents?.get("codex")?.uses?.name ?? "", // the model that really answers
    codex_models: runs.agents?.get("codex")?.choices ?? [], // what the person's ChatGPT account offers, known once it has started
    plan: runs.agents?.list.find((a) => a.plan && a.state !== "off")?.plan ?? null, // how full the person's plan is
    agents: runs.agents?.states() ?? {}, // every agent the service can keep out of sight (src/channel/hidden.js)
    providers,
  };
}

// The live video service turning live video on picks: the saved one when it is realtime, else
// the first realtime provider in the config.
function livePick(s, all) {
  const live = all.filter((p) => p.realtime);
  return live.find((p) => p.name === s.provider)?.name ?? live[0]?.name;
}

// reasoning: the thinking level of `provider` (or of the current planner provider).
// realtime: live video on (with `provider` a realtime provider, else the one livePick names) or off.
export function setDecider(runs, { decider, provider, bridge_id, claude_model, claude_effort, codex_model, codex_effort, reasoning, realtime } = {}) {
  if (bridge_id !== undefined) runs.channel.select(bridge_id);
  if (realtime === true || (realtime === undefined && provider !== undefined)) addLiveService(runs, provider);
  const s = agentSettings(runs.rt);
  const all = runs.rt.cfg.providers ?? [];
  const patch = {};
  if (decider !== undefined) patch.decider = decider;
  if (claude_model !== undefined) patch.claudeModel = claude_model;
  if (codex_model !== undefined) patch.codexModel = codex_model;
  if (codex_effort !== undefined) patch.codexEffort = codex_effort;
  if (claude_effort !== undefined) patch.claudeEffort = claude_effort;
  if (realtime === true) {
    const name = all.some((p) => p.name === provider && p.realtime) ? provider : livePick(s, all);
    if (!name) throw new Error("no live video service is set up; add one in Settings > Model > Live video");
    const was = livePlanner(s, all) ? s.beforeLive : runs.plannerName(s);
    Object.assign(patch, { realtime: true, provider: name, beforeLive: was ?? "" });
    // Live video is the built-in planner: the MCP agent would never run it.
    if ((patch.decider ?? s.decider) !== "local") patch.decider = "local";
  } else if (realtime === false) {
    const back = provider ?? (all.some((p) => p.name === s.beforeLive && !p.realtime) ? s.beforeLive : "");
    Object.assign(patch, { realtime: false, provider: back, beforeLive: "" });
    if (back) patch.plannerPinned = true;
  } else if (provider !== undefined) {
    patch.provider = provider;
    const p = all.find((x) => x.name === provider);
    // A realtime provider picked as the model is live video on; any other pick turns live video off.
    if (p?.realtime) Object.assign(patch, { realtime: true, beforeLive: livePlanner(s, all) ? s.beforeLive ?? "" : runs.plannerName(s) ?? "" });
    else if (p) Object.assign(patch, { plannerPinned: true, ...(s.realtime && { realtime: false, beforeLive: "" }) });
  }
  if (reasoning !== undefined) patch.reasoning = { provider: provider ?? runs.provider(undefined, s).name, level: reasoning };
  if (Object.keys(patch).length) saveAgentSettings(runs.rt, patch);
  return deciderInfo(runs);
}

// A live service picked before config.json lists it: its entry is added (file and memory), with no key in it, after
// the built-in preset when the file listed nothing, so it is never the only provider (issue #158).
function addLiveService(runs, name) {
  const v = LIVE_SERVICES.find((x) => x.name === name);
  const cfg = runs.rt.cfg;
  if (!v || (cfg.providers ?? []).some((p) => p.name === name)) return;
  const { label, ...entry } = v;
  cfg.providers = [...(cfg.providers ?? []), { ...entry, baseUrl: "" }];
  if (!cfg.file) return;
  const root = readRoot(cfg.file);
  root.providers = [...providersOf(root).filter((p) => p.name !== name), entry];
  writeAtomic(cfg.file, `${JSON.stringify(root, null, 2)}\n`, 0o644);
}
