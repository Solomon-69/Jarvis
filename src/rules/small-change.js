// "The scarf was blue, not red. Put that right in the list": the list was a file of the person's own, and the rule against writing over files left it wrong
// (thanks, 27 Dec 2026). A correction is not writing over: every line stays, one or two of them with a few other words. Only that is let through, only
// when the person asked for a change, and everything else still needs the word "replace".
const CHANGES = /\b(?:put (?:that|it|this|them) right|correct(?:ed|ion)?|chang(?:e|es|ed)|fix|edit|amend|adjust|rename|make (?:it|that|them)|add|was \S+(?: \S+){0,3},? not|not \S+(?: \S+){0,3},? but|corrige\w*|change[rz]|modifi\w+|corrig\w+|cambia\w*)\b/i;
const linesOf = (t) => String(t).replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
const words = (l) => l.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const FEW = 2, SHARE = 0.2;

/** Whether `next` is `old` with a few words put right: no line gone, at most two (or a fifth) of them changed, each still half the same. */
export function smallChange(old, next) {
  const a = linesOf(old), b = linesOf(next);
  if (b.length < a.length || !a.some((l) => l.trim())) return false;
  let changed = 0, j = 0;
  for (const line of a) {
    const same = b.indexOf(line, j);
    if (same >= 0) { j = same + 1; continue; }
    const now = words(b[j] ?? ""), was = words(line);
    if (!was.length || was.filter((w) => now.includes(w)).length * 2 < was.length) return false;
    changed++; j++;
  }
  return changed <= Math.max(FEW, Math.floor(a.length * SHARE));
}
export const asksForChange = (said) => [said].flat().some((s) => CHANGES.test(String(s ?? "")));
