// Which planner decides a command-bar task when the run names none. Every one of them is a brain the user chose or
// runs; there is no hosted default, so words never go to a service nobody picked. In order:
//   1. live video on the user's own key, when they set it up in config.json; then a model pinned in the command bar
//      (agent.plannerPinned, decider.js);
//   2. a model the user set up: a pick in the Agent menu or Model settings (agent.provider), an active provider that
//      is not the built-in Qwen4 preset (Ollama, LM Studio, their own endpoint, OPENSKYDIVE_PROVIDER), or the
//      preset itself while its server answers (they installed and run it);
//   3. none: NO_BRAIN, so the run says how to choose one (code no_model, delegate.js noAgent).
import { DEFAULT_PROVIDER } from "../config.js";
import { livePlanner } from "./settings.js";

// The planner name of a computer with no brain chosen yet. No provider can have it (providers.js checkName).
export const NO_BRAIN = "no-brain";
export const NO_BRAIN_TEXT = "No brain is connected yet. Open Settings > Model and start Claude, or run a free model on this Mac.";

// The built-in local preset exactly as shipped (name, server and model), which the apps write into a fresh
// config: being there is not a choice. Any edit to it makes it the user's own.
export const isPreset = (p) => !!p && p.name === DEFAULT_PROVIDER.name && p.baseUrl === DEFAULT_PROVIDER.baseUrl && p.model === DEFAULT_PROVIDER.model;

// The planner the user set up themselves (step 2), or undefined.
export function ownPlanner(cfg, settings = {}, reach) {
  const known = (n) => n && cfg.providers?.some((x) => x.name === n && !x.realtime) ? n : undefined;
  const picked = known(settings.provider) ?? known(cfg.agent?.provider);
  if (picked) return picked;
  const p = cfg.provider;
  if (!p || p.realtime) return undefined;
  if (!isPreset(p) || cfg.explicitProvider) return p.name;
  reach?.refresh?.(p);
  return reach?.known?.(p) === true ? p.name : undefined;
}

export function plannerName(rt, settings = {}, reach) {
  const { cfg } = rt;
  const live = livePlanner(settings, cfg.providers);
  if (live) return live;
  if (settings.plannerPinned && cfg.providers?.some((x) => x.name === settings.provider && !x.realtime)) return settings.provider;
  return ownPlanner(cfg, settings, reach) ?? NO_BRAIN;
}
