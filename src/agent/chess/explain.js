// Why a move was good, in a few words a person says: read from the two boards alone, nothing is guessed.
const NAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" }, WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const LINES = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
const isWhite = (p) => p === p.toUpperCase(), square = (f, r) => (f >= 0 && f < 8 && r >= 1 && r <= 8 ? "abcdefgh"[f] + r : null);

/** The squares a piece attacks from where it stands. */
export function attacks(at, from) {
  const p = at[from], kind = p.toLowerCase(), f = "abcdefgh".indexOf(from[0]), r = Number(from[1]), one = (list) => list.map(([a, b]) => square(f + a, r + b)).filter(Boolean);
  if (kind === "p") return one([[-1, isWhite(p) ? 1 : -1], [1, isWhite(p) ? 1 : -1]]);
  if (kind === "n") return one([[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]);
  if (kind === "k") return one([...LINES.b, ...LINES.r]);
  const out = [];
  for (const [a, b] of kind === "q" ? [...LINES.b, ...LINES.r] : LINES[kind]) for (let n = 1; n < 8; n++) { const s = square(f + a * n, r + b * n); if (!s) break; out.push(s); if (at[s]) break; }
  return out;
}

export function explain(before, after, move, me) {
  const from = move.slice(0, 2), to = move.slice(2, 4), p = before[from], kind = p.toLowerCase(), theirs = (s) => after[s] && isWhite(after[s]) !== (me === "w"), said = [];
  const taken = before[to] ?? (kind === "p" && from[0] !== to[0] ? "p" : null);
  if (kind === "k" && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) return "castles, the king is safe";
  if (taken) said.push(`takes a ${NAME[taken.toLowerCase()]}`);
  if (move[4]) said.push(`becomes a ${NAME[move[4]]}`);
  const hit = attacks(after, to).filter(theirs).map((s) => after[s].toLowerCase()), worth = WORTH[after[to].toLowerCase()], guarded = Object.keys(after).some((s) => theirs(s) && attacks(after, s).includes(to));
  if (hit.includes("k")) said.push("gives check");
  const big = hit.filter((k) => k !== "k" && (WORTH[k] > worth || !guarded && WORTH[k] >= 3)).sort((a, b) => WORTH[b] - WORTH[a]);
  if (big.length) said.push(`attacks the ${NAME[big[0]]}`);
  if (!said.length && "nb".includes(kind) && from[1] === (me === "w" ? "1" : "8")) said.push(`brings out the ${NAME[kind]}`);
  if (!said.length && kind === "p" && ["d4", "e4", "d5", "e5"].includes(to)) said.push("takes the centre");
  const kept = Object.keys(before).some((s) => before[s] && isWhite(before[s]) !== (me === "w") && attacks(before, s).includes(from));
  if (!said.length && kept && !guarded && kind !== "p") said.push(`brings the ${NAME[kind]} to safety`);
  return said.join(" and ") || `a better place for the ${NAME[kind]}`;
}
