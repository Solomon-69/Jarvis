// After a delete the rows of a list move up, so a place or number read before it now belongs to another row. Seven "press the row, Delete"
// pairs in one act took three notes that nobody had named (26 Dec 2026). One such pair is allowed per act; a new look comes before the next.
const WORD = /\b(?:delete|remove|move to (?:trash|bin)|supprimer|effacer|placer dans la corbeille|eliminar|borrar|trasladar a la papelera)\b/i;
const KEY = /^(?:(?:cmd|command)\+)?(?:delete|backspace|forwarddelete)$/i;

const deletes = (s) => (typeof s.key === "string" && KEY.test(s.key)) || [s.click, s.menu].some((v) => (typeof v === "string" || (Array.isArray(v) && typeof v[0] === "string")) && WORD.test(String(Array.isArray(v) ? v.at(-1) : v)));
/** Chosen by its number or its place, not by its name. */
const byPlace = (s) => typeof s.click === "number" || (Array.isArray(s.click) && typeof s.click[0] === "number");
/** Keys that delete letters are not meant: they follow typing, not a press on a row. */
const typing = (steps, i) => steps.slice(0, i).some((s) => "type" in s);

/** Does this act delete one thing by its place, and then another? */
export function deletesByPlaceTwice(steps) {
  const at = steps.flatMap((s, i) => (deletes(s) && !typing(steps, i) ? [i] : []));
  return at.length > 1 && steps.slice(at[0] + 1, at.at(-1)).some(byPlace);
}
export const ONE_DELETE = "not run: after the first delete the rows move, and the numbers and places of the others belong to other items. Delete one, look at the list again, then delete the next; or select them all first and delete once.";
