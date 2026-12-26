// "Stop listening" ends what goes on, in a sensible way: small things stop at once, but what would be lost or left half done (saving, sending,
// a download, an upload, an export, an installation) is finished first. A plain "stop" still stops everything.
const IMPORTANT = /\b(?:sav(?:e|es|ing)|send(?:s|ing)?|upload\w*|download\w*|export\w*|install\w*|back(?:ing)? ?up|render\w*|print\w*|pay\w*|buy\w*|order\w*|post(?:ing)?|publish\w*|cop(?:y|ying)|mov(?:e|ing)|zip\w*|convert\w*|enregistr\w*|envoi\w*|envoy\w*|t[ée]l[ée]charg\w*|guard\w*|envia\w*|descarg\w*)\b/i;

/** Is the task one that is better finished? By what the person asked for. */
export const isImportant = (run) => IMPORTANT.test((run?.said ?? [run?.instruction]).filter((s) => typeof s === "string").join(" "));

/** { stopped, finishing } : the words of what is still being finished, or null. */
export function windDown(runs) {
  const run = runs.active && !runs.active.result ? runs.active : null;
  for (const n of runs.line ?? []) n.stopped = true; // what waits in line never begins
  if (runs.suite && !runs.suite.result) runs.suite.stop();
  if (!run) return { stopped: false, finishing: null };
  if (!isImportant(run)) { run.stop(); return { stopped: true, finishing: null }; }
  const words = String(run.instruction ?? "").trim().replace(/[.!?]+$/, "");
  runs.publish({ type: "live", run_id: run.id, name: "finishing", state: "started", doing: `Still finishing: ${words.length > 48 ? `${words.slice(0, 47).trim()}…` : words}` });
  return { stopped: false, finishing: words };
}
