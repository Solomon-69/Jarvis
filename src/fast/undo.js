// Taking back more than was made. "Make the gate bigger", said in the middle of a drawing, was answered with cmd+z thirty times and the whole
// picture once more: 31 s, and anything the user had drawn there before could have gone with it. A change alters what it is about; many
// steps back in a row are for a user who asks for that.
const UNDO = /^(?:cmd|command|super|meta)\s*\+\s*z$/i, MOST = 5;
const ASKED = /(?<![\p{L}\p{N}])(?:undo\w*|take (?:it |that |this |them |everything |all )?(?:all )?back|(?:start|begin|do it|draw it|make it) (?:all )?(?:over|again|afresh|anew)|(?:from|at) (?:scratch|the beginning)|clear|wipe|empty|get rid of|go back|revert|annule\w*|défai\w+|recommenc\w+|efface\w*|deshac\w+|deshaz|empieza de nuevo|borra\w*)(?![\p{L}\p{N}])/iu;

const undos = (step) => (typeof step?.key === "string" && UNDO.test(step.key.trim()) ? Math.max(1, Number(step.repeat) || 1) : 0);

/** Why `step` may not take back so much, or null. `before`: the steps of this task in the app until now; `said`: the user's own words. */
export function undoesTooMuch(step, before = [], said = []) {
  let n = undos(step);
  if (!n) return null;
  for (let i = before.length - 1; i >= 0 && undos(before[i]); i--) n += undos(before[i]);
  if (n <= MOST || ASKED.test([said].flat().join(" "))) return null;
  return `not run: ${n} steps back in a row take away far more than a change is about, also what the user made before. What is there stays. Alter only the thing the change names: select it, then drag its corner, or delete it alone and make it anew; something new that belongs behind the rest is sent to the back. Do not select everything to delete it either.`;
}
