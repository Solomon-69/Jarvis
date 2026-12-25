// Status lines while a run recovers, in states the app translates (Runtime.strings): "retrying" with the wait,
// "switching" with the model it moves to. No "failed" or "error" word: the run is still going.
export function retryStatus(r) {
  if (r.switched_to) return ["switching", r.switched_to];
  return ["retrying", `${Math.max(1, Math.round(r.wait_ms / 1000))} s`];
}
