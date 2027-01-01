// Plays chess in the Mac's Chess app against the computer: the board is read from the app's own names, each move is worked out by the engine every Mac
// has (agent/chess/engine.js) and made with the mouse. {moves: 5} that many, without it the whole game; {board: "<FEN>"} only tells the best move.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fenOf, moveBetween, played, readBoard, same, wordsOf } from "../chess/board.js";
import { openEngine } from "../chess/engine.js";
import { explain } from "../chess/explain.js";

const APP = "com.apple.Chess", TABLE = "/System/Applications/Chess.app/Contents/Resources/Board.loctable";
const POLL_MS = 120, ANSWER_MS = 90_000, SHOWN_MS = 6000, THINK_S = 1, MOST = 200, TOLD = 6;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const FEN = /^(?:[1-8kqrbnp]+\/){7}[1-8kqrbnp]+ [wb](?: (?:-|[kq]{1,4})(?: (?:-|[a-h][36]))?)?(?: \d+ \d+)?$/i;

let words = null;
const ownWords = async () => (words ??= wordsOf(JSON.parse((await promisify(execFile)("/usr/bin/plutil", ["-convert", "json", "-o", "-", TABLE], { maxBuffer: 20_000_000 })).stdout)));

async function bestFor(board, open) {
  if (!FEN.test(String(board).trim())) return "error: {board} is a position in FEN, for example \"8/8/8/4k3/8/8/4P3/4K3 w - - 0 1\"";
  const [rows, turn, castle = "-"] = board.trim().split(/\s+/), engine = open();
  try { engine.start(`${rows} ${turn} ${castle} - 0 1`); return `ok: the best move is ${await engine.best(THINK_S)}`; } finally { engine.stop(); }
}

export async function runChess({ moves, board } = {}, { rt, agent, signal, names = ownWords, open = openEngine, wait = sleep } = {}) {
  if (board) return { text: await bestFor(board, open) };
  const engine = rt?.engine, x = engine?.x;
  if (typeof x?.ax !== "function" || typeof engine.plan !== "function") return { text: "error: no chess board can be read here" };
  const list = await names(), look = async () => readBoard(await x.ax(APP).catch(() => ""), list);
  const until = async (right, ms) => { for (const end = Date.now() + ms; ;) { if (signal?.aborted) return null; const b = await look(); if (b && right(b)) return b; if (Date.now() > end) return null; await wait(POLL_MS); } };
  let now = await until(() => true, 2500);
  if (!now) return { app: APP, text: "error: the Chess app shows no board: open Chess, cmd+n, then Start" };
  if (now.both || !now.computer) return { app: APP, text: "error: this game is not one against the computer, and only such games are played: cmd+n, choose Human vs. Computer, then Start" };
  const me = now.computer === "b" ? "w" : "b", most = Math.min(MOST, Number(moves) > 0 ? Math.round(Number(moves)) : MOST), done = [], brain = open();
  let known = null; // the board the engine has in mind
  const press = (...steps) => engine.plan({ app: APP, steps }, { signal, onStep: (s) => agent?.onStep?.(s) });
  const result = (text) => ({ app: APP, text });
  const told = () => done.slice(-TOLD).map((d) => `${d.move} (${d.why})`).join(", ");
  try {
    while (done.length < most) {
      now = now.over || now.turn === me ? now : await until((b) => b.over || b.turn === me, ANSWER_MS);
      if (signal?.aborted) break;
      if (!now) return result(`error: the computer has not moved for ${ANSWER_MS / 1000} s, after ${done.length} moves`);
      if (now.over) break;
      const theirs = known && moveBetween(known, now.at, me === "w" ? "b" : "w");
      if (theirs && same(played(known, theirs), now.at)) brain.tell(theirs); else brain.start(fenOf(now.at, me));
      const move = await brain.best(THINK_S), [from, to] = [move.slice(0, 2), move.slice(2, 4)], after = played(now.at, move), name = pieceName(now.at[from], list);
      if (!name) return result(`error: the engine's move ${move} does not fit the board on the screen`);
      const taken = now.at[to] && pieceName(now.at[to], list), why = explain(now.at, after, move, me);
      const r = await press({ click: `${name}, ${from}` }, { click: taken ? `${taken}, ${to}` : to });
      if (r?.ok === false) return result(`error: ${r.failed?.error ?? "the click did not work"} (at the move ${move}, after ${done.length} moves)`);
      const shown = await until((b) => !same(b.at, now.at), SHOWN_MS);
      if (signal?.aborted) break;
      if (!shown) return result(`error: the board did not take the move ${move}; look at what the window shows`);
      done.push({ move, why }); known = after; now = shown;
    }
  } finally { brain.stop(); }
  if (!now?.over && !signal?.aborted) now = (await until((b) => b.over || b.turn === me, ANSWER_MS)) ?? now; // the computer's answer belongs to it
  const mine = me === "w" ? "white" : "black", end = now?.over === "draw" ? "a draw" : now?.over ? (now.over === mine ? "won by checkmate" : "lost") : null;
  return result(`ok: ${done.length} move${done.length === 1 ? "" : "s"} played as ${mine}${end ? `; the game is over: ${end}` : ""}. ${done.length > TOLD ? "The last: " : ""}${told()}. ${end ? "" : standing(now?.at, me)}`.trim());
}

const pieceName = (letter, list) => [...list.pieces].find(([, l]) => l === letter)?.[0] ?? null;
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function standing(at, me) {
  const sum = Object.values(at ?? {}).reduce((s, p) => s + WORTH[p.toLowerCase()] * ((p === p.toUpperCase()) === (me === "w") ? 1 : -1), 0);
  return sum === 0 ? "The pieces are even." : `${Math.abs(sum)} point${Math.abs(sum) === 1 ? "" : "s"} ${sum > 0 ? "ahead" : "behind"} in pieces.`;
}
