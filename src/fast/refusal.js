// What a page answers to a press: "Not saved. Notes must end with your initials." The press itself worked, so the words "it's saved" went out with it
// (Claude Dive's race course, 27 Dec 2026). When something new on the screen sounds like that, Claude reads it before anything is said.
const NO = /\b(?:not (?:been )?(?:saved|sent|added|created|submitted|accepted|valid|allowed|available|found)|(?:could|can|did|was|is)(?: ?n[o’']t| not) (?:be )?(?:sav|sen[dt]|add|creat|submit|process|complet|find|found)\w*|cannot be|failed|went wrong|error|invalid|incorrect|try again|must (?:be|end|start|contain|have|include|not|match)|(?:is|are) (?:required|missing)|required field|please (?:enter|fill|choose|select|check|correct|complete|provide)|already (?:taken|exists|in use)|no longer available)\b/i;
const PRESSED = (s) => "click" in s || "menu" in s || /^(?:return|enter|cmd\+(?:s|return|enter))$/i.test(String(s.key ?? ""));

/** The new line that says no, after steps with a press; null when there is none. `changed`: {text, whole} of what is new on the screen. */
export function refusal(steps, changed) {
  if (!changed || changed.whole || changed.same || !steps.some(PRESSED)) return null;
  const typed = steps.map((s) => (typeof s.type === "string" ? s.type.toLowerCase() : "")).filter(Boolean);
  const line = String(changed.text ?? "").split("\n").find((l) => !l.startsWith("gone:") && NO.test(l) && !typed.some((t) => l.toLowerCase().includes(t) && !NO.test(l.toLowerCase().replace(t, ""))));
  return line ? line.trim().slice(0, 240) : null;
}
