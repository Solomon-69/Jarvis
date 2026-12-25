// Why a run's planner failed, told to the user in a sentence. A failed planner never moves the task to another
// company's model: the words, screenshots and results stay with the brain the user chose.
import { LIVE_NAMES, isLocal } from "../status.js";
import { failureKind } from "./failure.js";

export { failureKind, quotaGone } from "./failure.js";

// The display name of a provider in the sentence: a live service's name (not "1.3.0.0"), else its model, else its name.
const label = (p) => String(LIVE_NAMES[p?.realtime] || p?.model || p?.name || "model");

export class PlannerFailure {
  constructor(provider) {
    this.provider = provider;
    this.failed = null; // { reason, from } when the run ended on the failure
  }

  /** Notes why the run's planner failed with `err` (not a stop or a steer). Always false: nothing takes over. */
  take(err, run) {
    const p = this.provider;
    const reason = failureKind(err, [p?.name, p?.model], { local: !!p && isLocal(p) });
    this.failed = { reason, from: label(p) };
    run.code = "model_failed";
    run.rt.log?.(`agent ${run.id} ${p?.name} failed (${reason}: ${String(err?.message ?? err).slice(0, 200)}), told to the user`);
    return false;
  }

  /** Fields the run's final event carries. */
  final() { return this.failed ? { fallback: this.failed } : {}; }
}
