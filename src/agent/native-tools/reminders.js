// macOS Reminders tool: add, list or complete reminders via Apple Events without GUI clicking.
import { asq, exec, jxa, osascript } from "./sh.js";

const APP = "com.apple.reminders";
// The third: asking for a new one (新建一条提醒, 加个提醒, 新增提醒).
const REMINDERS_RE = /提醒事项|提醒我|[建增加设設记記][^，。,.]{0,8}提醒|待办|日程提醒|\breminders?\b/i;

export const wantsReminders = (messages) =>
  messages.some((m) => m.role === "user" && typeof m.content === "string" && REMINDERS_RE.test(m.content));

export const REMINDERS_HELP = "Add, change, list, complete or delete reminders in Apple Reminders directly via Apple Events (much faster and more reliable than clicking Reminders UI). " +
  "Pass due_date (YYYY-MM-DD, \"today\", or \"tomorrow\") and due_time (\"09:00\", \"9 AM\", \"14:30\") when a date or time is requested.";

export const REMINDERS_PROPERTIES = {
  action: { type: "string", enum: ["add", "change", "list", "complete", "delete", "make_list"], description: "Operation to perform in Reminders" },
  title: { type: "string", description: "Reminder title (required but for list)" },
  new_title: { type: "string", description: "change: its new title. change keeps everything that is not given: with due_time alone the day stays" },
  due_date: { type: "string", description: "Optional due date: YYYY-MM-DD, today, or tomorrow" },
  due_time: { type: "string", description: "Optional due time: HH:MM (24h) or 9 AM / 3:30 PM" },
  list: { type: "string", description: "Reminders list name, only when the user names a list; never guess one. Omitted, add uses the list open in Reminders (else the default list) and list reads the default list" },
  notes: { type: "string", description: "Optional notes body for the reminder" },
  all: { type: "boolean", description: "delete: every one of that title" },
};

// Parse due_date + due_time into { year, month, day, hours, minutes } in local time, or null.
export function parseDueDateTime(dueDate, dueTime, now = new Date()) {
  if (!dueDate && !dueTime) return null;
  let d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
  if (dueDate) {
    const s = String(dueDate).trim().toLowerCase();
    if (s === "today" || s === "今天") {
      // keep today
    } else if (s === "tomorrow" || s === "明天") {
      d.setDate(d.getDate() + 1);
    } else {
      const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
      if (!m) throw new Error(`invalid due_date "${dueDate}" (use YYYY-MM-DD, today, or tomorrow)`);
      d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 9, 0, 0, 0);
    }
  }
  let hours = 9, minutes = 0;
  if (dueTime) {
    const t = String(dueTime).trim();
    const m12 = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(t);
    const m24 = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (m12) {
      hours = Number(m12[1]) % 12 + (m12[3].toLowerCase() === "pm" ? 12 : 0);
      minutes = Number(m12[2] ?? 0);
    } else if (m24) {
      hours = Number(m24[1]);
      minutes = Number(m24[2]);
    } else {
      throw new Error(`invalid due_time "${dueTime}" (use HH:MM or "9 AM")`);
    }
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) throw new Error(`invalid due_time "${dueTime}"`);
  }
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hours, minutes };
}

// The list open in Reminders, or "" when it cannot be read (not running, no window, no Accessibility).
// The window title is the app's name whatever list is open, so it says nothing. The content pane, the
// split group's AXLayoutArea, carries the open list's name as its AXIdentifier (macOS 27.2, 2026-12-23);
// a smart list such as Today puts its own name there, so it ends in the default list, as in the app itself.
const SHOWN_LIST = `ObjC.import("AppKit"); ObjC.import("ApplicationServices");
function run() {
  if (!$.AXIsProcessTrusted()) return "";
  const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier("${APP}");
  if (!Number(apps.count)) return "";
  const get = (el, n) => { const r = Ref(); return $.AXUIElementCopyAttributeValue(el, $(n), r) === 0 ? ObjC.castRefToObject(r[0]) : null; };
  const list = (el, n) => { const v = get(el, n), out = []; for (let i = 0; v && i < v.count; i++) out.push(v.objectAtIndex(i)); return out; };
  const text = (el, n) => { const v = get(el, n), u = v ? ObjC.unwrap(v) : ""; return typeof u === "string" ? u : ""; };
  const app = $.AXUIElementCreateApplication(apps.objectAtIndex(0).processIdentifier);
  const main = get(app, "AXMainWindow");
  for (const win of [...(main ? [main] : []), ...list(app, "AXWindows")]) {
    for (const split of list(win, "AXChildren").filter((e) => text(e, "AXRole") === "AXSplitGroup")) {
      const pane = list(split, "AXChildren").find((e) => text(e, "AXRole") === "AXLayoutArea");
      if (pane) return text(pane, "AXIdentifier");
    }
  }
  return "";
}`;
const shownList = (run) => jxa(SHOWN_LIST, 5000, run).catch(() => "");

/** Another day, time, title or note for one that is there. By clicks "Make that six o'clock instead" took 14.8 s (31 Dec 2026). */
async function change(args, { run, now }) {
  if (!args.title) return { text: "error: title is required for change: which one" };
  let dt;
  try { dt = parseDueDateTime(args.due_date, args.due_time, now()); } catch (e) { return { text: `error: ${e.message}` }; }
  if (!dt && !args.new_title && !args.notes) return { text: "error: nothing to change: give due_date, due_time, new_title or notes" };
  const out = await osascript(`tell application id ${asq(APP)}
      set ms to (every reminder whose name is ${asq(args.title)} and completed is false)
      if (count of ms) is 0 then set ms to (every reminder whose name contains ${asq(args.title)} and completed is false)
      if (count of ms) is 0 then return "missing"
      if (count of ms) > 1 then return "several " & (count of ms)
      set r to item 1 of ms
      ${dt ? `set old to due date of r
      set d to current date
      set day of d to 1
      set year of d to ${dt.year}
      set month of d to ${dt.month}
      set day of d to ${dt.day}
      set time of d to ${dt.hours * 3600 + dt.minutes * 60}
      ${args.due_date ? "" : `if old is not missing value then
        set d to old
        set time of d to ${dt.hours * 3600 + dt.minutes * 60}
      end if`}
      ${args.due_time ? "" : "if old is not missing value then set time of d to time of old"}
      set due date of r to d
      set remind me date of r to d` : ""}
      ${args.notes ? `set body of r to ${asq(args.notes)}` : ""}
      ${args.new_title ? `set name of r to ${asq(args.new_title)}` : ""}
      set d to due date of r
      if d is missing value then return "done" & tab & (name of r) & tab
      return "done" & tab & (name of r) & tab & (year of d) & "-" & ((month of d) as integer) & "-" & (day of d) & " " & (time of d)
    end tell`, 30000, run);
  const [state, name, due] = String(out).trim().split("\t");
  if (state === "missing") return { text: `error: no open reminder is called "${args.title}"` };
  if (state.startsWith("several")) return { text: `error: ${state.slice(8)} open reminders have "${args.title}" in their name; nothing was changed: give the whole title of the one` };
  const m = /^(\d+)-(\d+)-(\d+) (\d+)$/.exec(due ?? ""), two = (n) => String(n).padStart(2, "0");
  return { text: `ok: changed; read back: "${name}"${m ? `, due ${m[1]}-${two(m[2])}-${two(m[3])} ${two(Math.floor(m[4] / 3600))}:${two(Math.floor((m[4] % 3600) / 60))}` : ", no date"}` };
}

/** One reminder deleted by its whole title, and its day where that is given. By clicks the row under the pointer had moved up, and the one below went with it (1 Jan 2027). There is no way back in Reminders. */
async function remove(args, { run, now }) {
  if (!args.title) return { text: "error: title is required for delete" };
  let dt;
  try { dt = parseDueDateTime(args.due_date, args.due_time, now()); } catch (e) { return { text: `error: ${e.message}` }; }
  const day = dt && args.due_date ? `(d is not missing value and (year of d) is ${dt.year} and ((month of d) as integer) is ${dt.month} and (day of d) is ${dt.day})` : "true";
  const hour = dt && args.due_time ? `(d is not missing value and (time of d) is ${dt.hours * 3600 + dt.minutes * 60})` : "true";
  const out = String(await osascript(`tell application id ${asq(APP)}
      set ids to {}
      repeat with r in (every reminder whose name is ${asq(args.title)} and completed is false)
        set d to due date of r
        if ${day} and ${hour} then set end of ids to id of r
      end repeat
      set n to count of ids
      if n is 0 or (n > 1 and ${args.all ? "false" : "true"}) then return "no " & n
      repeat with i in ids
        delete (first reminder whose id is (contents of i))
      end repeat
      set k to 0
      repeat with i in ids
        if (count of (every reminder whose id is (contents of i))) > 0 then set k to k + 1
      end repeat
      return "left " & k & " of " & n
    end tell`, 30000, run)).trim();
  const [, how, a, b] = /^(no|left) (\d+)(?: of (\d+))?$/.exec(out) ?? [], when = args.due_date ? ` for ${args.due_date}` : "";
  if (how === "no") return { text: Number(a) ? `error: ${a} open reminders are called "${args.title}"${when}; nothing was deleted: give the due_date (and due_time) of the one that is meant, or all: true for every one of them` : `error: no open reminder is called "${args.title}"${when}; give the whole title as list shows it` };
  return { text: how === "left" && a === "0" ? `ok: deleted ${b === "1" ? "the reminder" : `${b} reminders called`} "${args.title}"${when}` : `error: not sure that it was deleted (${out})` };
}

export async function runReminders(args = {}, { run = exec, now = () => new Date() } = {}) {
  const action = String(args.action ?? "").toLowerCase();
  if (action === "list") {
    const target = args.list ? `list ${asq(args.list)}` : "default list";
    const out = await osascript(`tell application id ${asq(APP)}
      set out to {}
      repeat with r in (every reminder of ${target} whose completed is false)
        set end of out to (name of r)
      end repeat
      set AppleScript's text item delimiters to linefeed
      return out as text
    end tell`, 30000, run);
    return { text: out ? `ok: incomplete reminders:\n${out}` : "ok: no incomplete reminders found" };
  }
  if (action === "complete") {
    if (!args.title) return { text: "error: title is required for complete" };
    const out = await osascript(`tell application id ${asq(APP)}
      set ms to (every reminder whose name is ${asq(args.title)} and completed is false)
      if (count of ms) is 0 then return "missing"
      set completed of item 1 of ms to true
      return "done"
    end tell`, 30000, run);
    return { text: out === "done" ? `ok: completed reminder "${args.title}"` : `error: no incomplete reminder named "${args.title}"` };
  }
  if (action === "delete") return remove(args, { run, now });
  if (action === "make_list") {
    if (!args.list) return { text: "error: list is required for make_list" };
    const made = await osascript(`tell application id ${asq(APP)}
      if exists list ${asq(args.list)} then return "there"
      make new list with properties {name:${asq(args.list)}}
      return "made"
    end tell`, 30000, run);
    return { text: `ok: the list "${args.list}" ${made === "made" ? "is made" : "was already there"}` };
  }
  if (action === "change") return change(args, { run, now });
  if (action !== "add") return { text: "error: action must be add, change, list, complete or make_list" };
  if (!args.title) return { text: "error: title is required for add" };

  let dt;
  try { dt = parseDueDateTime(args.due_date, args.due_time, now()); } catch (e) { return { text: `error: ${e.message}` }; }
  const dateBlock = dt ? `set d to current date
    set day of d to 1
    set year of d to ${dt.year}
    set month of d to ${dt.month}
    set day of d to ${dt.day}
    set time of d to ${dt.hours * 3600 + dt.minutes * 60}` : "";
  const props = [`name:${asq(args.title)}`];
  if (dt) props.push("due date:d", "remind me date:d");
  if (args.notes) props.push(`body:${asq(args.notes)}`);

  // A list the user names wins; else the list open in Reminders, when exactly one list has that name;
  // else the default list, and the result says so, for the answer to pass on.
  const shown = args.list ? "" : await shownList(run);
  const pick = args.list ? `set targetList to list ${asq(args.list)}` : `set targetList to default list${shown && `
      set ms to (every list whose name is ${asq(shown)})
      if (count of ms) is 1 then
        set targetList to item 1 of ms
        set how to "shown"
      end if`}`;
  const out = await osascript(`${dateBlock}
    set how to "${args.list ? "named" : "default"}"
    tell application id ${asq(APP)}
      ${pick}
      make new reminder at targetList with properties {${props.join(", ")}}
      return how & linefeed & (name of targetList)
    end tell`, 30000, run);
  const [how, ...rest] = out.split("\n"), listName = rest.join("\n");
  const where = how === "shown" ? ", the list open in Reminders" : how === "default"
    ? `, the default list` : "";

  const when = dt ? ` due ${dt.year}-${String(dt.month).padStart(2, "0")}-${String(dt.day).padStart(2, "0")} ${String(dt.hours).padStart(2, "0")}:${String(dt.minutes).padStart(2, "0")}` : "";
  return { text: `ok: added reminder "${args.title}"${when} in list "${listName}"${where}` };
}
