// What the spoken tasks share: a folder of their own, files and pages put into it, and a look at what the apps show.
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export const DIR = join(homedir(), "Documents", "Jarvis Test", "Spoken");
export const sh = promisify(execFile), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const put = (n, t) => writeFileSync(join(DIR, n), t);
export const read = (n) => (existsSync(join(DIR, n)) ? readFileSync(join(DIR, n), "utf8") : "");
export const show = async (app, file) => { await sh("/usr/bin/open", ["-a", app, join(DIR, file)]); await wait(1500); };
export const osa = (s) => sh("/usr/bin/osascript", ["-e", s]).then((r) => r.stdout.trim(), () => "");
export const documents = () => osa('tell application "TextEdit" to get text of every document'); // our own files are the only thing looked for in it
export const page = (title, body) => `<!doctype html><meta charset="utf-8"><title>${title}</title><style>body{font:18px system-ui;margin:40px}label{display:block;margin:12px 0}td,th{padding:6px 18px 6px 0}</style><h1>${title}</h1>${body}`;

