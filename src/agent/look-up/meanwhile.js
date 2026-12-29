// Something that goes on being read while Claude already writes with what is there (look_up: the search has said it all, the places' own pages are still
// loading). Its words come with the answer to the next call of the same task; no task ends before it has seen them. Until 28 Dec 2026 Claude stood still
// for the 4 s of the pages and then thought for 10 s, one after the other.
export function goOn(rt, run, job) {
  const m = { run, over: false, text: "" };
  m.promise = Promise.resolve(job).then((t) => { m.text = t ?? ""; }, (e) => rt.log?.(`meanwhile: ${e.message}`)).finally(() => { m.over = true; });
  rt.meanwhile = m;
  return m.promise;
}
/** Over when nothing is being read any more. For whoever looks at the tabs: they come and go until then. */
export const quietAgain = (rt) => rt?.meanwhile?.promise ?? null;
const STILL_MS = 7000;
/** Waits for what is still being read for this task. A file made in 0.3 s was told as done before the places' own pages had been seen (29 Dec 2026). */
export async function allRead(rt, run, ms = STILL_MS) {
  if (!rt?.meanwhile || rt.meanwhile.run !== run || rt.meanwhile.over) return;
  let t; await Promise.race([rt.meanwhile.promise, new Promise((r) => { t = setTimeout(r, ms); })]); clearTimeout(t);
}
/** What has come for this task and was not told yet, "" when there is nothing (or not yet). */
export const waiting = (rt, run) => (rt?.meanwhile?.over && rt.meanwhile.run === run ? rt.meanwhile.text : "");
/** The same, and it counts as told. */
export function told(rt, run) {
  const s = waiting(rt, run);
  if (rt?.meanwhile?.over) rt.meanwhile = null;
  return s;
}
const WRITES = /\b(?:writ(?:e|ing)|make|create|build|prepare|draw up|fill in|put (?:it|them|that|this|everything|all)|table|list|document|spreadsheet|slides?|presentation|note|page (?:in|with|called)|summar(?:y|ise|ize))\b/i;
/** Is something to be written with what is looked up? Then its first version can be begun before the last page is read. */
export const isWritten = (said) => WRITES.test([said].flat().join(" "));
