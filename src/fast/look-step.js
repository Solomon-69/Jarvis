/** The step look_up of an act: the same facts for several names (agent/native-tools/look-up.js opens the searches and reads them). Returns what to
 * tell of step `n`, and whether the plan goes on. */
export async function lookStep(run, args, n) {
  const r = await run.execute("look_up", args), text = r.content[0].text;
  return r.isError ? { ok: false, said: `step ${n} failed: ${text.replace(/^error: /, "")}` } : { ok: true, said: `step ${n} done: ${text.replace(/^ok: /, "")}` };
}
