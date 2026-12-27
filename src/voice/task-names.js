// The names a task is about: files, folders, notes, calendars. They are said again a moment later ("call it Jarvis Test parade film" was heard as
// "grade film", 27 Dec 2026), so the recogniser listens for them for the rest of the conversation, beside the names on the screen (models.js).
import { basename, extname } from "node:path";

const KEYS = ["path", "file", "folder", "title", "name", "calendar", "list", "choose", "to", "from", "sheet", "query"];
const MOST = 40, SHORTEST = 5, LONGEST = 40, IN_A_FOLDER = 30;
const PLAIN = /^[\p{L}\p{N}][\p{L}\p{N} '’&-]*$/u;

const tidy = (v) => { const s = basename(String(v).trim()); return s.slice(0, s.length - extname(s).length).replace(/_/g, " ").trim(); };
const fits = (n) => n.length >= SHORTEST && n.length <= LONGEST && PLAIN.test(n) && !/^\d+$/.test(n);

/** The names in what a tool was given, and in the list of a folder it gave back. */
export function namesIn(ev) {
  const found = [], look = (v, depth) => {
    if (!v || typeof v !== "object" || depth > 4) return;
    for (const [k, x] of Object.entries(v)) if (typeof x === "string" && KEYS.includes(k)) found.push(tidy(x)); else if (typeof x === "object") look(x, depth + 1);
  };
  if (ev?.state === "started") look(ev.args, 0);
  if (ev?.state === "done" && ev.name === "files" && /\(\d+ items?\):\n/.test(ev.note ?? "")) found.push(...ev.note.split("\n").slice(1, IN_A_FOLDER + 1).map(tidy));
  return [...new Set(found.filter(fits))];
}

/** The names of this conversation's tasks, the newest first. */
export class TaskNames {
  constructor() { this.list = []; }
  /** Answers whether something new came in. */
  see(ev) {
    if (ev?.type !== "tool") return false;
    const news = namesIn(ev).filter((n) => !this.list.includes(n));
    if (news.length) this.list = [...news, ...this.list].slice(0, MOST);
    return news.length > 0;
  }
}
