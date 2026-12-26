// run_command: the Mac's own commands, for what they do faster or better than any app: finding files, making folders, copying, turning a
// picture into another format, asking the Mac about itself. One program with its arguments, never a line for a shell, so nothing can be
// chained on. Only the programs below. None of them can delete, write over, send, use the network or raise rights; files stay in the
// person's own folders. What changes something runs only when the person's own words ask for that kind of thing: words of a page, an
// email or a file never do.
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join, resolve } from "node:path";
import { exec, resolveHomePath } from "./sh.js";
import { runsCommands } from "../../rules/judge.js";
import { saidWords } from "../../rules/index.js";

const MOST = 6000, LONGEST_MS = 20_000;
const FOLDERS = /^\/(?:Applications|Volumes|tmp|private\/tmp|System\/Applications)(?:\/|$)/;
const has = (args, re) => args.some((a) => re.test(a));
const flags = (args) => args.filter((a) => /^-/.test(a));
const SORT = "sort|tidy|organi[sz]e|clean|arrange|put|range|trie";

/** program -> { at, no: flags that are refused, must, asked: the person's words it needs, fix(args) } */
const READS = {
  mdfind: { at: "/usr/bin/mdfind", no: /^-(?:live|0)$/ }, mdls: { at: "/usr/bin/mdls" }, ls: { at: "/bin/ls" }, wc: { at: "/usr/bin/wc" }, grep: { at: "/usr/bin/grep" }, head: { at: "/usr/bin/head" }, tail: { at: "/usr/bin/tail", no: /^-(?:f|F|.*f$)/ },
  sort: { at: "/usr/bin/sort", no: /^(?:-o|--output)/ }, stat: { at: "/usr/bin/stat" }, file: { at: "/usr/bin/file" }, du: { at: "/usr/bin/du" }, df: { at: "/bin/df" }, date: { at: "/bin/date", no: /^(?:-s|-f$|\d)/ }, cal: { at: "/usr/bin/cal" }, uptime: { at: "/usr/bin/uptime" },
  find: { at: "/usr/bin/find", no: /^-(?:delete|exec|execdir|ok|okdir|fprint\w*|fls)$/ }, diff: { at: "/usr/bin/diff" }, shasum: { at: "/usr/bin/shasum" }, plutil: { at: "/usr/bin/plutil", must: (a) => /^-(?:p|lint)$/.test(a[0]) },
  sw_vers: { at: "/usr/bin/sw_vers" }, system_profiler: { at: "/usr/sbin/system_profiler" }, pmset: { at: "/usr/bin/pmset", must: (a) => a[0] === "-g" }, sysctl: { at: "/usr/sbin/sysctl", must: (a) => a[0] === "-n" && a.length === 2 && !/=/.test(a[1]) },
  diskutil: { at: "/usr/sbin/diskutil", must: (a) => /^(?:list|info)$/.test(a[0]) }, networksetup: { at: "/usr/sbin/networksetup", must: (a) => /^-(?:get|list)/.test(a[0]) && !/password/i.test(a[0]) }, ps: { at: "/bin/ps", no: /[eE]ww|^-?E/ }, lsappinfo: { at: "/usr/bin/lsappinfo", must: (a) => /^(?:list|info|front)$/.test(a[0]) },
};
const CHANGES = {
  mkdir: { at: "/bin/mkdir", asked: `folder|directory|dossier|carpeta|${SORT}`, no: /^-m/, fix: (a) => ["-p", ...a.filter((x) => x !== "-p")] },
  cp: { at: "/bin/cp", asked: `cop(?:y|ies)|duplicate|back ?up|copie|copia`, no: /f/i, fix: (a) => ["-n", ...a.filter((x) => x !== "-n")] },
  mv: { at: "/bin/mv", asked: `move|rename|déplace|renomme|mueve|${SORT}`, no: /f/i, fix: (a) => ["-n", ...a.filter((x) => x !== "-n")] },
  touch: { at: "/usr/bin/touch", asked: "file|fichier|archivo", no: /^-[^c]/ },
  ditto: { at: "/usr/bin/ditto", asked: "zip|compress|archive|cop(?:y|ies)|unzip|unpack|extract", fresh: true },
  unzip: { at: "/usr/bin/unzip", asked: "unzip|unpack|extract|open|décompresse", no: /^-.*[oPp]/, fix: (a) => ["-n", ...a.filter((x) => x !== "-n")] },
  sips: { at: "/usr/bin/sips", asked: "picture|image|photo|screenshot|convert|resize|smaller|bigger|turn|rotate|crop|png|jpe?g|heic", must: (a) => a.includes("--out") || has(a, /^-(?:g|-getProperty)$/), fresh: true },
  textutil: { at: "/usr/bin/textutil", asked: "convert|document|text|word|html|rtf|turn", must: (a) => a[0] === "-info" || a.includes("-stdout") || a.includes("-output"), fresh: true },
  open: { at: "/usr/bin/open", asked: "open|show|play|launch|start|look|bring|ouvre|abre", no: /^(?:--args|-n|-F|--env|--stdin|--stdout|--stderr|-i|-o)$/, file: true },
  shortcuts: { at: "/usr/bin/shortcuts", asked: "shortcut|raccourci|atajo|run", must: (a) => /^(?:list|run|view)$/.test(a[0]) && !has(a, /^-(?:i|o)|^--(?:input|output)/) },
};
export const PROGRAMS = { ...READS, ...CHANGES };

export const COMMAND_HELP = `Run one of the Mac's own commands, the fastest way for files and facts: ${Object.keys(PROGRAMS).join(", ")}. program and args as a list, no shell, no pipes. It never deletes or writes over anything. Several that do not depend on each other: call them in the same turn.`;
export const COMMAND_PROPERTIES = {
  program: { type: "string", enum: Object.keys(PROGRAMS) },
  args: { type: "array", items: { type: "string" }, description: 'One entry for each argument, as in ["-name", "budget"]; paths may begin with ~' },
};
export const wantsCommand = (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && /\b(?:files?|folders?|disks?|storage|space left|battery|zip|unzip|convert|resize|pictures?|images?|photos?|pdfs?|documents?|downloads?|macos|memory|ip address|shortcuts?|command)\b/i.test(m.content));

const isFolder = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
const looksPath = (a) => /^(?:~|\/|\.{1,2}\/)/.test(a);
function place(a, home) {
  if (!looksPath(a)) return a;
  const full = a.startsWith("~") || !isAbsolute(a) ? null : resolve(a);
  return full && FOLDERS.test(full) ? full : resolveHomePath(a, { home });
}

/** { at, args } when this may run, else throws with the reason. `said`: the person's own words in this run. */
export function commandOf({ program, args = [] } = {}, { said = [], home = homedir(), exists = existsSync } = {}) {
  const p = Object.hasOwn(PROGRAMS, program) ? PROGRAMS[program] : null;
  if (!p) throw new Error(`${program || "this"} is not one of the commands Jarvis runs`);
  if (!Array.isArray(args) || args.length > 60 || args.some((a) => typeof a !== "string" || a.length > 2000 || a.includes("\0"))) throw new Error("args is a list of words");
  if (p.no && has(program === "find" || program === "date" ? args : flags(args), p.no)) throw new Error(`${program} may not be used with ${args.find((a) => p.no.test(a))}`);
  if (p.must && !p.must(args)) throw new Error(`${program} may not be used like this here`);
  if (p.asked && args[0] !== "list" && !said.some((s) => new RegExp(`(?<!\\p{L})(?:${p.asked})`, "iu").test(s))) throw Object.assign(new Error(`${program} changes something, and the user's own words did not ask for that`), { code: "words" });
  const full = args.map((a) => place(a, home));
  if (p.file && (has(full, /^[a-z][a-z0-9+.-]*:/i) || full.some((a) => runsCommands(a)))) throw new Error("open is for files, folders and apps here; a web address goes through open_app");
  const last = full.at(-1);
  if (p.fresh && looksPath(last ?? "") && exists(last) && /\.\w{2,5}$/.test(last) && full.length > 1 && !(program === "ditto" && full.includes("-x"))) throw new Error(`${last.split("/").pop()} is there already: use another name`);
  // -n leaves a file that is there alone and says nothing: that must not read as done.
  if (program === "cp" || program === "mv") for (const from of full.filter(looksPath).slice(0, -1)) {
    const to = isFolder(last) ? join(last, basename(from)) : last;
    if (exists(to)) throw new Error(`${basename(to)} is there already: use another name`);
  }
  return { at: p.at, args: p.fix ? p.fix(full) : full };
}

export async function runCommand(asked = {}, { run = exec, said = saidWords(), home } = {}) {
  try {
    const { at, args } = commandOf(asked, { said, ...(home && { home }) });
    const out = await run(at, args, { timeout: LONGEST_MS });
    const text = String(out ?? "").trim();
    return { text: `ok: ${text ? (text.length > MOST ? `${text.slice(0, MOST)}\n… (${text.length - MOST} more characters)` : text) : "done, nothing to show"}` };
  } catch (e) { return { text: `error: ${String(e.message).slice(0, 400)}` }; }
}
