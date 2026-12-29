// run_command: the Mac's own commands, for what they do faster or better than any app: finding files, making folders, copying, turning a
// picture into another format, asking the Mac about itself. One program with its arguments, never a line for a shell. Every program has its
// exact forms below and nothing else is let through: no form deletes, writes over, sends, uses the network, raises rights or runs another
// program, and command-paths.js keeps all of them out of keys, mail, browser data and settings. What makes or moves something runs only when
// the person's own words ask for it and name it: the words of a page, an email or a file never count.
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, join } from "node:path";
import { exec } from "./sh.js";
import { safePath } from "./command-paths.js";
import { appOfAddress, throughApp } from "../../maps/app-links.js";
import { saidWords } from "../../rules/index.js";
import { openBehind } from "../../hands.js";

const MOST = 6000, LONGEST_MS = 20_000, FIND_MS = 5000;
/** What an empty answer of these means. */
const NOTHING = { grep: "nothing there matches", diff: "no difference: the two are the same", find: "nothing found" };
const NUM = /^\d{1,9}$/, TEXT = /^[^\0]*$/, WORD = /^\w+$/, SORT = "sort|tidy|organi[sz]e|clean up|arrange|trie|range|ordena";
const PATH = "path", NEW = "new"; // NEW: made by the command, so nothing may stand there

// at: the program. flags: options without a value. takes: options with one or more values. rest: what the other words are; min, max: how many.
// asked: the verbs it needs in the person's words. adds: it only adds a file, so "convert this" names it well enough.
const READS = {
  mdfind: { at: "/usr/bin/mdfind", takes: { "-name": [TEXT], "-onlyin": [PATH] }, rest: TEXT, max: 1 },
  mdls: { at: "/usr/bin/mdls", takes: { "-name": [WORD] }, rest: PATH, min: 1 },
  ls: { at: "/bin/ls", flags: /^-[laht1RSrpTU]+$/, rest: PATH, min: 1 },
  wc: { at: "/usr/bin/wc", contents: true, flags: /^-[lwcm]+$/, rest: PATH, min: 1 },
  grep: { at: "/usr/bin/grep", contents: true, flags: /^-[rinlcwEFhHaovsx]+$/, takes: { "-m": [NUM], "-A": [NUM], "-B": [NUM], "-C": [NUM] }, first: TEXT, rest: PATH, min: 2, before: ["--exclude-dir=.*", "--exclude-dir=Library", "--exclude=.*", "--exclude=*.pem", "--exclude=*.key", "--exclude=id_*"] },
  head: { at: "/usr/bin/head", contents: true, takes: { "-n": [NUM], "-c": [NUM] }, rest: PATH, min: 1 }, tail: { at: "/usr/bin/tail", contents: true, takes: { "-n": [NUM], "-c": [NUM] }, rest: PATH, min: 1 },
  stat: { at: "/usr/bin/stat", flags: /^-x$/, takes: { "-f": [TEXT] }, rest: PATH, min: 1 }, file: { at: "/usr/bin/file", flags: /^-[bI]+$/, rest: PATH, min: 1 },
  du: { at: "/usr/bin/du", flags: /^-[shkmcx]+$/, takes: { "-d": [NUM] }, rest: PATH, min: 1 }, df: { at: "/bin/df", flags: /^-[hH]$/, rest: /^\/$/, max: 1 },
  
  // Without -j a time given to `date` sets the clock: then only a form to show it in ("+%Y") may be there.
  date: { at: "/bin/date", flags: /^-(?:j|u|v[+-]?\d+[ymwdHMS])$/, takes: { "-f": [/^[%\w :+\-/.,]{2,40}$/] }, rest: /^(?:\+|[\w :+\-/.,]{4,40}$)/, max: 2, sure: (args, list) => args.includes("-j") || (!args.includes("-f") && list.every((a) => a.startsWith("+"))) },
  cal: { at: "/usr/bin/cal", rest: NUM, max: 2 }, uptime: { at: "/usr/bin/uptime", max: 0 },
  find: { at: "/usr/bin/find", lead: true, flags: /^-(?:not|empty|ls)$/, takes: { "-name": [TEXT], "-iname": [TEXT], "-path": [TEXT], "-ipath": [TEXT], "-type": [/^[fdl]$/], "-maxdepth": [NUM], "-mindepth": [NUM], "-mtime": [/^[+-]?\d+$/], "-mmin": [/^[+-]?\d+$/], "-size": [/^[+-]?\d+[ckMG]?$/], "-newer": [PATH], "-newermt": [/^\d{4}-\d\d-\d\d(?: \d\d:\d\d(?::\d\d)?)?$/] }, rest: PATH, min: 1 },
  zipinfo: { at: "/usr/bin/zipinfo", contents: true, flags: /^-1$/, rest: PATH, min: 1, max: 1 },
  diff: { at: "/usr/bin/diff", contents: true, flags: /^-[uqrwiB]+$/, rest: PATH, min: 2, max: 2 }, shasum: { at: "/usr/bin/shasum", takes: { "-a": [NUM] }, rest: PATH, min: 1 },
  plutil: { at: "/usr/bin/plutil", contents: true, takes: { "-p": [PATH], "-lint": [PATH] }, max: 0, need: ["-p", "-lint"] },
  sw_vers: { at: "/usr/bin/sw_vers", flags: /^-{1,2}(?:productName|productVersion|buildVersion)$/, max: 0 },
  system_profiler: { at: "/usr/sbin/system_profiler", takes: { "-detailLevel": [/^(?:mini|basic)$/] }, rest: /^SP(?:Hardware|Software|Displays|Storage|Power|USB|Bluetooth|Audio|Memory|Camera|Network)DataType$/, min: 1 },
  pmset: { at: "/usr/bin/pmset", takes: { "-g": [/^(?:batt|ps|therm|assertions|cap|custom)$/] }, max: 0, need: ["-g"] },
  sysctl: { at: "/usr/sbin/sysctl", takes: { "-n": [/^(?:hw|vm|machdep\.cpu)\.[\w.]+$|^kern\.(?:osversion|osproductversion|boottime|hostname)$/] }, max: 0, need: ["-n"] },
  diskutil: { at: "/usr/sbin/diskutil", first: /^(?:list|info)$/, rest: /^(?:disk[\ds]+|\/)$/, min: 1, max: 2 },
  networksetup: { at: "/usr/sbin/networksetup", flags: /^-(?:listallhardwareports|listallnetworkservices)$/, takes: { "-getinfo": [TEXT], "-getairportnetwork": [WORD], "-getairportpower": [WORD], "-getdnsservers": [TEXT] }, max: 0 },
  ps: { at: "/bin/ps", flags: /^-[Arm]$/, takes: { "-o": [/^(?:(?:pid|ppid|pcpu|pmem|rss|etime|user|ucomm|comm)=?,?)+$/], "-p": [NUM] }, max: 0, need: ["-o"] },
};
const CHANGES = {
  mkdir: { at: "/bin/mkdir", asked: `(?:folder|directory|dossier|carpeta)|${SORT}`, flags: /^-p$/, rest: NEW, min: 1, before: ["-p"] },
  touch: { at: "/usr/bin/touch", asked: "(?:make|create|new|crée|crea)\\w*", rest: NEW, min: 1 },
  cp: { at: "/bin/cp", asked: "cop(?:y|ies)|duplicat|back ?up|copie|copia|duplique", flags: /^-[RrapnX]+$/, rest: PATH, min: 2, into: true, before: ["-n"], adds: true },
  mv: { at: "/bin/mv", asked: `move|put|rename|déplace|renomme|mueve|mets|${SORT}`, flags: /^-n$/, rest: PATH, min: 2, into: true, before: ["-n"] },
  ditto: { at: "/usr/bin/ditto", asked: "zip|compress|archive|unzip|unpack|extract|décompresse", flags: /^(?:-[ckx]|-ck|-xk|--sequesterRsrc|--keepParent)$/, rest: PATH, min: 2, max: 2, lastNew: true, adds: true, sure: (a, l) => (a.some((x) => /^-x/.test(x)) ? /\.zip$/i.test(l.at(-2)) : a.some((x) => /^-c/.test(x)) && /\.zip$/i.test(l.at(-1))) && a.some((x) => /^-.?k$/.test(x)) },
  unzip: { at: "/usr/bin/unzip", asked: "unzip|unpack|extract|décompresse|descomprime", flags: /^-n$/, takes: { "-d": [NEW] }, rest: PATH, min: 1, max: 1, before: ["-n"], need: ["-d"], late: true, adds: true },
  sips: { at: "/usr/bin/sips", asked: "convert|resize|smaller|bigger|turn|rotate|crop|make|save|scale|convertis|convierte", takes: { "-s": [/^(?:format|formatOptions|dpiWidth|dpiHeight)$/, WORD], "-Z": [NUM], "--resampleWidth": [NUM], "--resampleHeight": [NUM], "-z": [NUM, NUM], "-r": [NUM], "-c": [NUM, NUM], "--out": [NEW] }, rest: PATH, min: 1, max: 1, need: ["--out"], late: ["--out"], adds: true },
  textutil: { at: "/usr/bin/textutil", tip: ". A new Word file or PDF is one call of files write, with the wanted ending and plain text ({red: words} are coloured)", asked: "convert|turn|make|save|convertis|convierte", takes: { "-convert": [/^(?:txt|rtf|rtfd|html|doc|docx|odt)$/], "-output": [NEW] }, rest: PATH, min: 1, max: 1, need: ["-output"], adds: true },
  open: { at: "/usr/bin/open", asked: "open|show|play|look at|reveal|ouvre|montre|abre|muestra", flags: /^-R$/, takes: { "-a": [/^(?:Preview|TextEdit|QuickTime Player|Pages|Numbers|Keynote|Finder|Music|Photos)$/] }, rest: PATH, min: 1, sure: (a, l) => a.includes("-R") || l.every(opens) },
  shortcuts: { at: "/usr/bin/shortcuts", first: /^(?:list|run)$/, rest: TEXT, min: 1, max: 2, free: (a) => a.length === 1 && a[0] === "list", names: (a, said) => a[0] === "run" && a.length === 2 && plain(a[1]).length > 2 && said.some((s) => /shortcut|raccourci|atajo/i.test(s) && ` ${plain(s)} `.includes(` ${plain(a[1])} `)) },
};
export const PROGRAMS = { ...READS, ...CHANGES };

const SHOWN = Object.keys(PROGRAMS).filter((n) => n !== "zipinfo"); // that one is only what unzip -l becomes
export const COMMAND_HELP = `Run one of the Mac's own commands, the fastest way for files and facts: ${SHOWN.join(", ")}. program and args as a list, no shell, no pipes, only plain options; paths begin with ~ or /. It never deletes or writes over anything: ditto ["-c","-k",folder,"new.zip"], unzip [file,"-d",new folder], sips ["-s","format","png",file,"--out",new file]. Several that do not depend on each other: call them in the same turn.`;
export const COMMAND_PROPERTIES = {
  program: { type: "string", enum: SHOWN },
  args: { type: "array", items: { type: "string" }, description: 'One entry for each argument, as in ["-name", "budget"]; paths may begin with ~' },
};
export const wantsCommand = (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && /\b(?:files?|folders?|disks?|storage|space left|battery|zip|unzip|convert|resize|pictures?|images?|photos?|pdfs?|documents?|downloads?|macos|memory|ip address|shortcuts?|command)\b/i.test(m.content));

const plain = (s) => String(s).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const isFolder = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
/** Documents, pictures, sound, film and plain folders: nothing that runs, installs or leads to the web. */
const opens = (p) => /^\.(?:pdf|txt|md|rtfd?|docx?|xlsx?|pptx?|pages|numbers|key|csv|png|jpe?g|heic|gif|tiff?|webp|mp3|m4a|wav|aiff?|mp4|mov|m4v)$/i.test(extname(p)) || (!extname(p) && isFolder(p));
const COMMON = new Set(["users", "volumes", "the", "and", "for", "new", "copy", "file", "folder", "jpg", "png", "txt", "pdf", "zip"]);
const THIS = /(?<!\p{L})(?:this|that|these|those|it|them|selected|ce|cette|ces|este|esta|eso)(?!\p{L})/iu;

/** Do the person's words name one of these files or the folder it lies in? */
function named(paths, said, home, adds) {
  const heard = new Set(said.flatMap((s) => plain(s).split(" "))), words = paths.flatMap((p) => plain(p.startsWith(home) ? p.slice(home.length) : p).split(" "));
  if (paths.some((p) => said.some((s) => ` ${plain(s)} `.includes(` ${plain(basename(p)) || "/"} `)))) return true;
  return words.some((w) => w.length > 2 && !COMMON.has(w) && (heard.has(w) || heard.has(w.replace(/s$/, "")))) || (adds && said.some((s) => THIS.test(s)));
}

function value(kind, v, o) {
  if (v === undefined) throw new Error("a value is missing");
  if (kind === PATH) return safePath(v, o);
  if (kind === NEW) {
    const p = safePath(v, { ...o, write: true });
    if (o.exists(p)) throw new Error(`${basename(p)} is there already: ${o.program === "mkdir" ? "it does not have to be made, go on" : "use another name"}`);
    return p;
  }
  if (!kind.test(v)) throw new Error(`“${v.slice(0, 40)}” is not allowed here`);
  return v;
}

/** The words of a command, each checked against its form: { opts, list } in the order the program wants them. */
function read(program, p, args, given) {
  const o = { ...given, program };
  const opts = [], list = [], late = [];
  for (let i = 0; i < args.length; i++) {
    const a = p.lead && args[i] === "!" ? "-not" : args[i], kinds = p.takes && Object.hasOwn(p.takes, a) ? p.takes[a] : null;
    if (kinds) {
      const got = [a, ...kinds.map((k) => value(k, args[++i], o))];
      (p.late === true || (Array.isArray(p.late) && p.late.includes(a)) || p.lead ? late : opts).push(...got);
    } else if (a.startsWith("-")) {
      if (!p.flags?.test(a)) throw new Error(`${program} may not be used with ${a.slice(0, 40)}${p.tip ?? ""}`);
      (p.lead ? late : opts).push(a);
    } else list.push(value(p.first && !list.length ? p.first : p.rest ?? /^$/, a, o));
  }
  if (list.length < (p.min ?? 0) || list.length > (p.max ?? 40)) throw new Error(`${program} may not be used like this here${p.tip ?? ""}`);
  if (p.need && !p.need.some((n) => args.includes(n))) throw new Error(`${program} may not be used like this here (it needs ${p.need.join(" or ")})`);
  return { opts, list, late };
}

/** { at, args } when this may run, else throws with the reason. `said`: the person's own words in this run. */
export function commandOf({ program, args = [] } = {}, { said = [], home = homedir(), exists = existsSync, real } = {}) {
  // What is in an archive: only looked at, so nobody has to ask for unpacking (archives, 28 Dec 2026).
  if (program === "unzip" && Array.isArray(args) && args.length === 2 && args.includes("-l")) return commandOf({ program: "zipinfo", args: ["-1", ...args.filter((a) => a !== "-l")] }, { said, home, exists, ...(real && { real }) });
  const p = Object.hasOwn(PROGRAMS, program) ? PROGRAMS[program] : null;
  if (!p) throw new Error(`${program || "this"} is not one of the commands Jarvis runs`);
  if (!Array.isArray(args) || args.length > 60 || args.some((a) => typeof a !== "string" || a.length > 2000 || a.includes("\0"))) throw new Error("args is a list of words");
  const o = { home, exists, real, contents: p.contents }, { opts, list, late } = read(program, p, args, o);
  if (p.lastNew || p.into) list[list.length - 1] = safePath(list.at(-1), { ...o, write: true });
  if (p.lastNew && exists(list.at(-1))) throw new Error(`${basename(list.at(-1))} is there already: use another name`);
  if (p.into) for (const from of list.slice(0, -1)) {
    safePath(from, { ...o, write: true });
    const to = isFolder(list.at(-1)) ? join(list.at(-1), basename(from)) : list.at(-1);
    if (exists(to)) throw new Error(`${basename(to)} is there already: use another name`); // -n would leave it alone and say nothing
    if (list.length > 2 && !isFolder(list.at(-1))) throw new Error("several files go into a folder that is there");
  }
  if (p.sure && !p.sure(args, list)) throw new Error(program === "open" ? "open is for documents, pictures, films and folders here; apps and web addresses go through open_app" : `${program} may not be used like this here`);
  if (Object.hasOwn(CHANGES, program) && !p.free?.(args)) {
    const asked = p.names ? p.names(args, said) : said.some((s) => new RegExp(`(?<!\\p{L})(?:${p.asked})`, "iu").test(s)) && named([...list, ...late, ...opts].filter((a) => a.startsWith("/")), said, home, p.adds);
    if (!asked) throw Object.assign(new Error(`${program} changes something, and the user's own words did not ask for that${p.tip ?? ""}`), { code: "words" });
  }
  // A zip is for others: without the Mac's hidden helper files, which stand beside each picture as "._harbour.jpg" on a Windows computer (photos, 27 Dec 2026).
  if (program === "ditto" && opts.some((o) => /^-c/.test(o))) return { at: p.at, args: ["--norsrc", "--noextattr", "--noqtn", ...opts.filter((o) => o !== "--sequesterRsrc"), ...list, ...late] };
  return { at: p.at, args: [...(p.before ?? []).filter((b) => !opts.includes(b)), ...opts, ...list, ...late] };
}

export async function runCommand(asked = {}, { run = exec, said = saidWords(), home } = {}) {
  try {
    const link = asked.program === "open" && asked.args?.length === 1 && appOfAddress(asked.args[0]) ? throughApp({ url: asked.args[0] }) : null;
    if (link) { await run("/usr/bin/open", openBehind(["-a", link.app, link.file]), { timeout: LONGEST_MS }); return { text: `ok: ${link.app} shows it: look at ${link.app} next` }; }
    const { at, args } = commandOf(asked, { said, ...(home && { home }) });
    const slow = asked.program === "find"; // the whole of Documents took 20 s, and then nothing of it was shown (hall, 27 Dec 2026)
    const out = await run(at, asked.program === "open" ? openBehind(args) : args, { timeout: slow ? FIND_MS : LONGEST_MS, ...((asked.program === "grep" || asked.program === "diff") && { partly: "(some of it could not be read)" }), ...(slow && { part: `… stopped after ${FIND_MS / 1000} s, there may be more: mdfind -name finds a name at once` }) });
    const text = String(out ?? "").trim();
    return { text: `ok: ${text ? (text.length > MOST ? `${text.slice(0, MOST)}\n… (${text.length - MOST} more characters)` : text) : NOTHING[asked.program] ?? "done, nothing to show"}` };
  } catch (e) { return { text: `error: ${String(e.message).slice(0, 400)}${asked.program === "open" ? ". Nothing is lost: do it now with open_app {app, file} or open_app {app, url}" : ""}` }; }
}
