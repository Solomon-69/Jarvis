/** Steps that are a tool of their own: { name of the step: tool }. */
export const OWN_STEPS = ["look_up", "save_pdf", "geo", "krillion", "chess"];
/** The step look_up of an act: the same facts for several names (agent/native-tools/look-up.js opens the searches and reads them). Returns what to
 * tell of step `n`, and whether the plan goes on. */
export async function lookStep(run, { tool = "look_up", args }, n) {
  const r = await run.execute(tool, args), text = r.content[0].text;
  return r.isError ? { ok: false, said: `step ${n} failed: ${text.replace(/^error: /, "")}` } : { ok: true, said: `step ${n} done: ${text.replace(/^ok: /, "")}`, pictures: r.content.filter((c) => c.type === "image") };
}
