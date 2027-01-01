// Chess in the Mac's own app: the board is read by the app's names, in any language, and every move is made on the screen.
import { test } from "node:test";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { fenOf, moveBetween, played, readBoard, wordsOf } from "../src/agent/chess/board.js";
import { openEngine } from "../src/agent/chess/engine.js";
import { explain } from "../src/agent/chess/explain.js";
import { runChess } from "../src/agent/native-tools/chess.js";

const EN = { engine_player: "Computer", white_move_msg: "White to Move", black_move_msg: "Black to Move", white_win_msg: "White wins!", black_win_msg: "Black wins!", draw_msg: "Draw!" };
const FR = { engine_player: "Ordinateur", white_move_msg: "C’est aux blancs d’avancer", black_move_msg: "C’est aux noirs d’avancer", white_win_msg: "Les blancs ont gagné !", black_win_msg: "Les noirs ont gagné !", draw_msg: "Partie nulle." };
for (const [t, c, n] of [[EN, { white: "white", black: "black" }, { king: "king", queen: "queen", rook: "rook", bishop: "bishop", knight: "knight", pawn: "pawn" }]]) for (const k of Object.keys(c)) for (const [p, w] of Object.entries(n)) t[`${k}_${p}`] = `${c[k]} ${w}`;
for (const [p, w] of Object.entries({ king: "roi", queen: "dame", rook: "tour", bishop: "fou", knight: "cavalier", pawn: "pion" })) { FR[`white_${p}`] = `${w} blanc${w === "dame" || w === "tour" ? "he" : ""}`; FR[`black_${p}`] = `${w} noir${w === "dame" || w === "tour" ? "e" : ""}`; }
const WORDS = wordsOf({ en: EN, fr: FR, LocProvenance: "x" });
const START = {}; "RNBQKBNR".split("").forEach((p, i) => { const f = "abcdefgh"[i]; START[`${f}1`] = p; START[`${f}2`] = "P"; START[`${f}7`] = "p"; START[`${f}8`] = p.toLowerCase(); });
const LETTER = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
const tree = (at, title, t = EN) => `Window: "${title}", App: Chess.\n0 standard window ${title}, ID: _NS:577, Secondary Actions: Raise\n\t1 container ID: _NS:381\n`
  + [1, 2, 3, 4, 5, 6, 7, 8].flatMap((r) => [..."abcdefgh"].map((f) => f + r)).map((s, i) => { const p = at[s]; return `\t\t${i + 2} button ${p ? `${t[`${p === p.toUpperCase() ? "white" : "black"}_${LETTER[p.toLowerCase()]}`]}, ${s}` : s}`; }).join("\n");

test("the board is read by the app's own names, in English and in French", () => {
  const b = readBoard(tree(START, "Game 3 | Sam Poe - Computer   (White to Move)"), WORDS);
  assert.deepEqual([fenOf(b.at, b.turn), b.computer, b.over], ["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "b", null]);
  const f = readBoard(tree(START, "Partie 1 | Ordinateur - Sam Poe   (C’est aux noirs d’avancer)", FR), WORDS);
  assert.deepEqual([Object.keys(f.at).length, f.turn, f.computer], [32, "b", "w"]);
  assert.equal(readBoard(tree(START, "Game 1 | Sam - Computer   (Black wins!)"), WORDS).over, "black");
  assert.equal(readBoard("Window: \"Recipes\", App: Safari.\n0 button Start", WORDS), null);
});
test("a move is read from two looks: plain, taking, castling, in passing, a new queen", () => {
  assert.equal(moveBetween(START, played(START, "e2e4"), "w"), "e2e4");
  const c = { e1: "K", h1: "R", a1: "R", e8: "k", d5: "p", e5: "P", a7: "P", b8: "n" };
  for (const m of ["e1g1", "e1c1", "a7b8q", "a7a8n"]) assert.equal(moveBetween(c, played(c, m), "w"), m);
  assert.deepEqual(played(c, "e5d6"), { e1: "K", h1: "R", a1: "R", e8: "k", d6: "P", a7: "P", b8: "n" });
  assert.equal(moveBetween(c, played(c, "e5d6"), "w"), "e5d6");
});
test("why a move was good comes from the board alone", () => {
  assert.equal(explain(START, played(START, "e2e4"), "e2e4", "w"), "takes the centre");
  assert.equal(explain(START, played(START, "g1f3"), "g1f3", "w"), "brings out the knight");
  const fork = { e1: "K", b5: "N", e8: "k", a8: "r" };
  assert.equal(explain(fork, played(fork, "b5c7"), "b5c7", "w"), "gives check and attacks the rook");
});

/** A Chess app that answers each move with the next of `replies`. */
function app({ replies, title = (t) => `Game | Sam - Computer   (${t})`, at = START, ends = null }) {
  const s = { at: { ...at }, turn: "White to Move", from: null, clicks: [] };
  const x = { ax: async () => tree(s.at, title(s.turn)) };
  const plan = async ({ steps }) => {
    for (const { click } of steps) { s.clicks.push(click); const q = /([a-h][1-8])$/.exec(click)[1]; if (!s.from) { s.from = q; continue; } s.at = played(s.at, s.from + q); s.from = null; const r = replies.shift(); if (r) s.at = played(s.at, r); else s.turn = ends ?? "Black to Move"; }
    return { ok: true };
  };
  return { s, rt: { engine: { x, plan } } };
}
const brain = (moves, log = []) => () => ({ log, start: (f) => log.push(f), tell: (m) => log.push(m), best: async () => moves.shift(), stop: () => log.push("stop") });
const with_ = (rt, moves, log) => ({ rt, names: async () => WORDS, open: brain(moves, log), wait: async () => {} });

test("so many moves as were asked for, each clicked on the board, the engine told what the computer played", async () => {
  const { s, rt } = app({ replies: ["d7d5", "d8d5"] }), log = [], r = await runChess({ moves: 2 }, with_(rt, ["e2e4", "e4d5"], log));
  assert.match(r.text, /^ok: 2 moves played as white\. e2e4 \(takes the centre\), e4d5 \(takes a pawn[^)]*\)\. The pieces are even\.$/);
  assert.deepEqual(s.clicks, ["white pawn, e2", "e4", "white pawn, e4", "black pawn, d5"]);
  assert.deepEqual(log.slice(1), ["d7d5", "stop"]);
});
test("the whole game ends with its result", async () => {
  const { rt } = app({ replies: [], ends: "White wins!" });
  assert.match((await runChess({}, with_(rt, ["e2e4"]))).text, /the game is over: won by checkmate/);
});
test("only against the computer, never against a person", async () => {
  const { s, rt } = app({ replies: [], title: (t) => `Game | Sam - Alex   (${t})` });
  assert.match((await runChess({}, with_(rt, ["e2e4"]))).text, /^error: this game is not one against the computer/);
  assert.equal(s.clicks.length, 0);
});
test("a board that stays as it was is said, and nothing is clicked again", async () => {
  const { rt } = app({ replies: [] }); rt.engine.plan = async () => ({ ok: true });
  const t0 = Date.now, r = await runChess({ moves: 1 }, { ...with_(rt, ["e2e4"]), wait: async () => { Date.now = ((n) => () => n)(Date.now() + 1000); } }).finally(() => { Date.now = t0; });
  assert.match(r.text, /did not take the move e2e4/);
});
test("the engine of the Mac finds mate in one, in about a second", { skip: !existsSync("/System/Applications/Chess.app/Contents/Resources/sjeng.ChessEngine") }, async () => {
  const e = openEngine(), t = Date.now();
  try { e.start("r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 0 1"); assert.equal(await e.best(1), "f3f7"); assert.ok(Date.now() - t < 6000); } finally { e.stop(); }
});
test("{board} only tells the best move, and a wrong position is said", async () => {
  assert.equal((await runChess({ board: "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1" }, { open: brain(["e1d2"]) })).text, "ok: the best move is e1d2");
  assert.match((await runChess({ board: "the board" }, { open: brain([]) })).text, /^error/);
});
