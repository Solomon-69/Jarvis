// The base of RunManager that picks its brains: the planner's provider, the planner, the pointing and memory models.
import { ChatBrain } from "./chat.js";
import { RealtimeBrain } from "./realtime.js";
import { DoubaoBrain } from "./doubao.js";
import { agentSettings, plannerConfig } from "./settings.js";
import { isLocal } from "../status.js";
import { plannerName, isPreset, NO_BRAIN, NO_BRAIN_TEXT } from "./planner-pick.js";

export class RunBrains {
  provider(name, settings = {}) {
    const cfg = this.rt.cfg;
    const wanted = name ?? this.plannerName(settings);
    const p = cfg.providers.find((x) => x.name === wanted);
    if (!p && wanted === NO_BRAIN) throw Object.assign(new Error(NO_BRAIN_TEXT), { code: "no_model" });
    if (!p) throw new Error(`unknown provider "${wanted}"`);
    return p;
  }

  // The planner provider when the run names none (planner-pick.js): live video, a model pinned in the command bar,
  // a model the user set up, else none (NO_BRAIN).
  plannerName(settings = {}) { return plannerName(this.rt, settings, this.reach); }
  // false when the planner is a local model whose server does not answer (none installed): "auto"
  // then hands the words to the MCP agent, and the observer and intent check go without a model.
  plannerUsable(settings = {}) {
    if (this.brains.planner) return true;
    try { return this.reach.usable(this.provider(undefined, settings)); } catch { return false; }
  }

  brain(p, settings = {}) {
    if (this.brains.planner) return this.brains.planner(p);
    if (p.realtime) {
      if (!(settings.realtime ?? this.rt.cfg.agent?.realtime)) throw new Error(`provider "${p.name}" is a realtime brain; enable agent.realtime in the config first`);
      const b = p.realtime === "doubao" ? new DoubaoBrain({ ...p, speech: settings.voice }) : new RealtimeBrain({ ...p, speech: settings.voice });
      return Object.assign(b, { onVoice: (v) => this.voice.hear(b, v) }); // its own voice is the spoken feedback
    }
    return new ChatBrain(plannerConfig(p, settings));
  }

  // The planner as a plain chat model, for point shots sent to "the model" (src/point/forward.js): null when
  // the planner is realtime or unreachable.
  pointBrain(settings = agentSettings(this.rt)) {
    if (this.brains.point) return this.brains.point();
    try {
      const p = this.provider(undefined, settings);
      if (!p || p.realtime || !this.reach.usable(p)) return null;
      return new ChatBrain({ ...plannerConfig(p, { reasoning: "off" }), agentMaxTokens: 1024 });
    } catch { return null; }
  }

  // May the side jobs that read the user's words (the intent check, the memory observer) use provider `p`? A model on
  // this computer always may. A model elsewhere only when the user picked that very one and it is what decides the
  // tasks: with an MCP agent such as Claude deciding, their words go to that agent and to nobody else.
  mayHear(p, settings = {}) {
    if (!p || isPreset(p) || isLocal(p)) return !!p;
    if (settings.decider === "mcp" || this.channel.delegates(settings)) return false;
    const picked = settings.memoryProvider ?? settings.provider ?? this.rt.cfg.agent?.provider ?? this.rt.cfg.provider?.name;
    return p.name === picked;
  }

  // Observer and reflector: agent.memoryProvider, else the planner's provider (not a realtime one).
  memoryBrain(settings, planner) {
    if (this.brains.memory) return this.brains.memory();
    if (!this.plannerUsable(settings)) return null;
    const p = this.rt.cfg.providers.find((x) => x.name === (settings.memoryProvider ?? planner.name));
    if (!p || p.realtime || !this.mayHear(p, settings)) return null;
    return new ChatBrain({ ...plannerConfig(p, { reasoning: "off" }), agentMaxTokens: 2048 });
  }
}
