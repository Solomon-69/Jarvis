// Until when a game is played: "level 8", "a row of 8", "score 15", "8 digits", "5 rounds". Finished means done right, not only begun: level 8
// is reached when its answer was taken as right.
const KINDS = [["level", /\b(?:level|levels|stage|niveau|nivel|stufe)\b/i], ["score", /\b(?:score|points?|punkte|puntos)\b/i], ["round", /\b(?:rounds?|times|games?|tours?|runden?|rondas?)\b/i], ["row", /\b(?:row|digits?|long|sequence|pattern|colou?rs?|lights?|numbers?|series|chiffres?|dígitos?)\b/i]];
const MOST = 500;

/** {of: "level" | "score" | "round" | "row", n} or null for as far as it goes. What is not understood is an error, never a guess. */
export function goalOf(until) {
  if (until === undefined || until === null || until === "" || /^(?:lost|end|the end|as far as (?:you can|possible))$/i.test(String(until))) return null;
  const text = typeof until === "object" ? Object.entries(until).map(([k, v]) => `${k} ${v}`).join(" ") : String(until), n = Number(/\d+/.exec(text)?.[0]), of = KINDS.find(([, re]) => re.test(text))?.[0];
  if (!of || !(n >= 1 && n <= MOST)) throw new Error(`until "${text.slice(0, 40)}" is not understood: say "level 8", "row 8" (its length), "score 15" or "round 5"`);
  return { of, n };
}

export const sayGoal = (g) => (g.of === "row" ? `a row of ${g.n}` : g.of === "round" ? `${g.n} rounds` : `${g.of} ${g.n}`);
