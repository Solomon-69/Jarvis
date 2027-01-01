// A chess board as the Chess app names it to a screen reader ("white pawn, e2", "pion blanc, e2"), and as a chess engine wants it (FEN).
export const FILES = "abcdefgh";
const PIECES = { king: "k", queen: "q", rook: "r", bishop: "b", knight: "n", pawn: "p" };
const START = { e1: "K", a1: "R", h1: "R", e8: "k", a8: "r", h8: "r" };

/** The app's own words in every language it speaks: { pieces: name → letter, white, black: whose turn, over: [[words, result]], computer }. */
export function wordsOf(table) {
  const out = { pieces: new Map(), white: new Set(), black: new Set(), over: new Map(), computer: new Set() }, put = (s, v) => typeof v === "string" && v.trim() && s.add(v.trim().toLowerCase());
  for (const t of Object.values(table ?? {})) {
    if (!t || typeof t !== "object") continue;
    for (const [name, letter] of Object.entries(PIECES)) {
      if (t[`white_${name}`]) out.pieces.set(t[`white_${name}`].toLowerCase(), letter.toUpperCase());
      if (t[`black_${name}`]) out.pieces.set(t[`black_${name}`].toLowerCase(), letter);
    }
    put(out.white, t.white_move_msg); put(out.black, t.black_move_msg); put(out.computer, t.engine_player);
    for (const [k, r] of [["white_win_msg", "white"], ["black_win_msg", "black"], ["draw_msg", "draw"]]) if (t[k]) out.over.set(t[k].trim().toLowerCase(), r);
  }
  return out;
}

const plain = (s) => String(s).replace(/\u00a0|\u202f/g, " ").toLowerCase();
/** { at: {e2: "P"}, title, turn: "w"|"b"|null, over: "white"|"black"|"draw"|null, computer: "w"|"b"|null } or null when no board is shown. */
export function readBoard(tree, words) {
  const text = plain(tree), at = {}; let squares = 0;
  for (const m of text.matchAll(/(?:^|[\s"])(?:button|bouton)?\s*([^\n,"]*?),? ?\b([a-h][1-8])\b(?=\s*(?:$|[\n",(]))/gm)) {
    const name = m[1].replace(/^\d+\s+/, "").replace(/^(?:button|bouton)\s+/, "").trim(), p = words.pieces.get(name);
    if (p) { at[m[2]] = p; squares++; }
  }
  if (squares < 2 || !Object.values(at).includes("K") || !Object.values(at).includes("k")) return null;
  const title = (/window:? "([^"]*)"/.exec(text) ?? /standard window ([^\n]*)/.exec(text))?.[1] ?? "";
  const has = (set) => [...set].some((w) => title.includes(plain(w)));
  const over = [...words.over].find(([w]) => title.includes(plain(w)))?.[1] ?? null;
  const names = /(?:\||^)\s*([^|(]*?)\s+[-–]\s+([^|(]*?)\s*(?:\(|$)/.exec(title), isComputer = (s) => words.computer.has(String(s ?? "").trim());
  return { at, title, turn: has(words.white) ? "w" : has(words.black) ? "b" : null, over, computer: isComputer(names?.[2]) ? "b" : isComputer(names?.[1]) ? "w" : null, both: isComputer(names?.[1]) && isComputer(names?.[2]) };
}

/** Castling is allowed where king and rook still stand at home: what came before the first look cannot be known. */
export function fenOf(at, turn) {
  const rows = [];
  for (let r = 8; r >= 1; r--) {
    let row = "", gap = 0;
    for (const f of FILES) { const p = at[f + r]; if (!p) gap++; else { row += (gap || "") + p; gap = 0; } }
    rows.push(row + (gap || ""));
  }
  const home = (...s) => s.every((q) => at[q] === START[q]), may = [home("e1", "h1") && "K", home("e1", "a1") && "Q", home("e8", "h8") && "k", home("e8", "a8") && "q"].filter(Boolean).join("");
  return `${rows.join("/")} ${turn} ${may || "-"} - 0 1`;
}

const isWhite = (p) => p === p.toUpperCase();
/** The move of `turn` between two looks as "e7e5", "e1g1" or "a2a1q"; null when it is not exactly one. */
export function moveBetween(before, after, turn) {
  const mine = (p) => p && isWhite(p) === (turn === "w"), squares = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const left = squares.filter((s) => mine(before[s]) && before[s] !== after[s]), come = squares.filter((s) => mine(after[s]) && after[s] !== before[s]);
  if (left.length === 2 && come.length === 2) {
    const from = left.find((s) => before[s].toLowerCase() === "k"), to = come.find((s) => after[s].toLowerCase() === "k");
    return from && to ? from + to : null;
  }
  if (left.length !== 1 || come.length !== 1) return null;
  const was = before[left[0]], is = after[come[0]];
  return was === is ? left[0] + come[0] : was.toLowerCase() === "p" ? left[0] + come[0] + is.toLowerCase() : null;
}
/** The board after a move. */
export function played(at, move) {
  const [from, to, as] = [move.slice(0, 2), move.slice(2, 4), move[4]], next = { ...at }, p = next[from];
  if (!p) return next;
  delete next[from];
  if (p.toLowerCase() === "p" && from[0] !== to[0] && !at[to]) delete next[to[0] + from[1]]; // taken in passing
  next[to] = as ? (isWhite(p) ? as.toUpperCase() : as) : p;
  if (p.toLowerCase() === "k" && from[0] === "e" && "cg".includes(to[0]) && from[1] === to[1]) { const [a, b] = to[0] === "g" ? ["h", "f"] : ["a", "d"]; next[b + to[1]] = next[a + to[1]]; delete next[a + to[1]]; }
  return next;
}
export const same = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((s) => a[s] === b[s]);
