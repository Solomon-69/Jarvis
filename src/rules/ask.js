// "Ask me first" (founder's words, 2026-12-25): before Jarvis sends, deletes, buys, replaces a file or says yes to a web site, the person
// is asked on Jarvis's own card. The card is built from what the code read (app, window, button), never from words of the AI or the
// page. A yes counts once, for that one press. It must be a real click: the app looks at who made the click (AskCard.swift) and signs the
// answer with a key only it and this service know, so neither the AI, a page nor another program can say yes. No answer is a no.
import { randomUUID, timingSafeEqual } from "node:crypto";

export const ASK_MS = 5 * 60_000;
// Taken out of the environment at once, so no program this service starts (the hidden Claude among them) inherits it.
const KEY = process.env.OPENSKYDIVE_ASK_KEY ?? "";
delete process.env.OPENSKYDIVE_ASK_KEY;
const open = new Map(); // id -> settle(ok)

const same = (a, b) => { const x = Buffer.from(String(a ?? "")), y = Buffer.from(String(b ?? "")); return x.length === y.length && x.length > 0 && timingSafeEqual(x, y); };

/** An answer from the app. True when it was for an open question and came with the right key. */
export function answer({ id, ok, key } = {}, secret = KEY) {
  const settle = open.get(String(id));
  if (!settle || !same(key, secret)) return false;
  settle(ok === true ? "yes" : "no");
  return true;
}

const CARD = {
  send: ["Send this?", "Send"], destroy: ["Delete this for good?", "Delete"], delete: ["Delete this?", "Delete"], pay: ["Buy this?", "Buy"],
  replace: ["Replace the file that is there?", "Replace"], allow: ["Say yes to this?", "Allow"], install: ["Install this?", "Install"], security: ["Change this setting?", "Change it"],
};

/** The question for a run: resolves to "yes", "no", "late" (nobody answered) or "stopped". */
export function askPerson({ emit, onStop }, { rule, what, app = "", window = "", dialog = "", button = "" }, { ms = ASK_MS } = {}) {
  const id = randomUUID(), [title, yes] = CARD[rule] ?? ["Go on?", "Yes"];
  return new Promise((done) => {
    const settle = (how) => {
      if (!open.delete(id)) return;
      clearTimeout(late);
      emit({ type: "ask_end", id, answer: how });
      done(how);
    };
    const late = setTimeout(() => settle("late"), ms);
    late.unref?.();
    open.set(id, settle);
    onStop?.(() => settle("stopped"));
    emit({ type: "ask", id, title, yes, no: "No", rule, app: String(app).slice(0, 80), window: String(window).slice(0, 160), button: String(button).slice(0, 80), detail: String(dialog || "").slice(0, 400) || (window || button ? "" : String(what)) });
  });
}
