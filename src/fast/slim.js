// The screen in few words, for the deciding agent that Jarvis keeps running out of sight. A window's accessibility tree is mostly
// boxes around things: this keeps what can be pressed or typed in, each with its number, and the text that can be read, and drops
// the rest. After an action only what changed is said, which works because the helper lets an element keep its number from one
// read to the next (native AXTree.swift, Numbering).
const ATTR = /(?:^|, | )(Description|Help|ID|Value|Secondary Actions): /;
// Two-word roles first, so "pop up button" is not read as a role "pop" with a title.
const ROLES = ["standard window", "full screen button", "minimise button", "minimize button", "close button", "zoom button", "pop up button", "pop-up button", "menu button", "radio button",
  "toggle button", "disclosure triangle", "search text field", "secure text field", "text entry area", "text field", "text area", "search field", "combo box", "check box", "scroll area", "scroll bar",
  "split group", "tab group", "radio group", "outline row", "table row", "value indicator", "increment arrow button", "decrement arrow button", "increment page button", "decrement page button", "content list",
  "draggable section", "date time area", "colour well", "color well", "web area", "html content", "layout area", "layout item", "menu bar item", "menu bar", "menu item", "level indicator", "progress indicator",
  // The typed fields of a web form, as the browser names them: without these, "number field Nights" was read as text and could not be filled in.
  "number field", "numeric field", "email field", "email address field", "telephone number field", "phone number field", "url field", "date field", "time field", "month field", "month and year field",
  "week field", "week and year field", "date and time field", "local date and time field", "password field", "field",
  "switch", "button", "link", "text", "heading", "image", "container", "group", "toolbar", "table", "outline", "list", "row", "cell", "column", "sheet", "dialog", "system dialog", "popover", "tab", "slider", "stepper", "incrementor", "checkbox", "unknown", "splitter",
  "navigation", "region", "banner", "main", "article", "form", "search", "footer", "complementary", "status", "alert", "window", "element", "grid", "list marker", "list box", "option", "browser", "matte", "ruler"]
  .sort((a, b) => b.length - a.length);
const PRESS = /button|link|field|text entry area|combo box|check ?box|switch|slider|stepper|incrementor|triangle|tab$|menu item|option|date time area|colou?r well|^text area|search$/;
const ROW = /^(?:outline row|table row|row|cell|option)$/;
const SECTION = /^(?:sheet|dialog|system dialog|popover|toolbar|alert|web area|html content|navigation|tab group|banner|form)$/;
const NOISE = /^(?:scroll bar|value indicator|splitter|(?:increment|decrement) (?:arrow|page) button|close button|full screen button|minimi[sz]e button|zoom button|list marker|column|ruler|matte)$/;
export const MAX_SLIM = 7000;
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const depthOf = (l) => l.length - l.replace(/^\t+/, "").length;

/** One line of a tree: {n, depth, role, states, name, value, id} or null. */
export function readLine(line) {
  const m = /^(\t*)(\d+) (.*)$/.exec(line);
  if (!m) return null;
  let head = m[3];
  const attrs = {};
  const at = ATTR.exec(head);
  if (at) {
    let rest = head.slice(at.index);
    head = head.slice(0, at.index);
    for (let a; (a = ATTR.exec(rest)); ) {
      const after = rest.slice(a.index + a[0].length), next = ATTR.exec(after);
      attrs[a[1]] = (next ? after.slice(0, next.index) : after).trim();
      rest = next ? after.slice(next.index) : "";
    }
  }
  const low = head.toLowerCase(), role = ROLES.find((r) => low === r || low.startsWith(`${r} `) || low.startsWith(`${r},`)) ?? low.split(" ")[0];
  let title = head.slice(role.length).trim(), states = [];
  const st = /^\(((?:disabled|selected|expanded)(?:, (?:disabled|selected|expanded))*)\)\s*/.exec(title);
  if (st) { states = st[1].split(", "); title = title.slice(st[0].length); }
  return { n: Number(m[2]), depth: m[1].length, role, states, name: (title || attrs.Description || "").trim(), help: attrs.Help ?? "", value: attrs.Value ?? "", id: attrs.ID ?? "" };
}

const shortRole = (r) => r.replace("pop-up", "pop up").replace("text entry area", "text area").replace("search text field", "search field").replace("outline row", "row").replace("table row", "row").replace("checkbox", "check box");

const TEXT_LINE = 400;
/** The tree as rows {key, text}: key is the element's number, or null for text that is only read. */
export function slimRows(tree) {
  const lines = String(tree ?? "").split("\n"), head = lines[0] ?? "", rows = [], menus = [], tail = [];
  let row = null; // the list row that is being gathered: its texts become its name
  let words = [];
  // Text in a row, 400 characters to a line. All of it: cut off after the first line, a handbook of 150 rules ended at rule 5 (27 Dec 2026).
  const flush = () => {
    let line = "";
    for (const w of words) { if (line && line.length + w.length + 3 > TEXT_LINE) { rows.push({ key: null, text: line }); line = ""; } line = line ? `${line} · ${w}` : cut(w, TEXT_LINE); }
    if (line) rows.push({ key: null, text: line });
    words = [];
  };
  const endRow = () => {
    if (!row) return;
    const name = cut([row.name, ...row.texts].filter((t, i, a) => t && a.indexOf(t) === i).join(" · "), 160);
    if (name || row.selected) rows.splice(row.at, 0, { key: row.n, text: `${row.n} ${row.role}${row.selected ? " (selected)" : ""}${name ? ` "${name}"` : ""}` });
    row = null;
  };
  let inMenus = -1;
  for (const raw of lines.slice(1)) {
    const e = readLine(raw);
    if (!e) {
      const menu = inMenus >= 0 && /^\t+\d+ (.+)$/.exec(raw);
      if (menu) menus.push(menu[1]); else if (raw.trim() && !/^\s*\d+ /.test(raw)) tail.push(raw.trim());
      continue;
    }
    if (e.role === "menu bar") { flush(); endRow(); inMenus = e.depth; continue; }
    if (inMenus >= 0) { menus.push(raw.replace(/^\s*\d+ /, "")); continue; }
    if (row && e.depth <= row.depth) endRow();
    if (NOISE.test(e.role)) continue;
    const role = shortRole(e.role), off = e.states.includes("disabled");
    if (ROW.test(e.role) && !(row && e.role === "cell")) {
      flush(); endRow();
      if (e.role !== "cell" || e.name) { row = { n: e.n, depth: e.depth, role, name: e.name || e.value, texts: [], selected: e.states.includes("selected"), at: rows.length }; continue; }
    }
    if (PRESS.test(e.role)) {
      flush();
      const name = e.name || e.help || (e.value && !/field|area|combo/.test(e.role) ? "" : "") || e.id;
      const flags = [off && "off", e.states.includes("selected") && "selected", e.states.includes("expanded") && "open"].filter(Boolean);
      const box = /check ?box|switch|toggle|radio/.test(e.role) && /^[012]$/.test(e.value);
      if (box) flags.push(["not ticked", "ticked", "partly"][e.value]);
      rows.push({ key: e.n, text: `${e.n} ${role}${name ? ` "${cut(name, 90)}"` : ""}${flags.length ? ` (${flags.join(", ")})` : ""}${e.value && !box && e.value !== name ? ` = "${cut(e.value, 120)}"` : ""}` });
      continue;
    }
    if (SECTION.test(e.role)) { flush(); endRow(); rows.push({ key: null, text: `[${role}${e.name ? ` ${cut(e.name, 80)}` : ""}]` }); continue; }
    const said = (e.role === "text" || e.role === "heading" ? e.value || e.name : e.name || (e.role === "image" ? "" : e.value)).trim();
    if (!said) continue;
    if (row) { row.texts.push(cut(said, 90)); continue; }
    if (e.role === "heading") { flush(); rows.push({ key: null, text: `# ${cut(said, 120)}` }); continue; }
    if (e.role === "image") { flush(); rows.push({ key: e.n, text: `${e.n} image "${cut(said, 70)}"` }); continue; }
    if (words.at(-1) !== said) words.push(cut(said, 240));
  }
  flush(); endRow();
  // A heading over nothing, and a text that only repeats the row before it, say nothing.
  const kept = rows.filter((r, i) => !(r.key === null && r.text.startsWith("[") && (i === rows.length - 1 || rows[i + 1].text.startsWith("["))) && !(r.key === null && i && rows[i - 1].text.includes(`"${r.text}"`)));
  return { head: head.replace(/^Window: /, "").replace(/, App: (.*)\.$/, " in $1"), rows: kept, menus, tail };
}

export function slimText({ head, rows, menus, tail }, max = MAX_SLIM) {
  const out = [head];
  let used = head.length, left = 0;
  for (const r of rows) { if (used + r.text.length > max) { left++; continue; } out.push(r.text); used += r.text.length + 1; }
  if (left) out.push(`(${left} more rows: observe with find: "word" to see those with that word)`);
  if (menus.length) out.push(`menus: ${menus.join(", ")}`);
  return [...out, ...tail].join("\n");
}

/** The rows with one of the words of "a|b". */
const LABEL = 60;
export function findRows(slim, find, max = MAX_SLIM, { value = false } = {}) {
  const want = String(find).toLowerCase().split("|").map((w) => w.trim()).filter(Boolean);
  const hit = slim.rows.map((r) => want.some((w) => r.text.toLowerCase().includes(w)));
  // `value`: the row after a short one belongs to it ("Elevation", then "6,190 m").
  const rows = slim.rows.filter((r, i) => hit[i] || (value && hit[i - 1] && slim.rows[i - 1].text.length < LABEL));
  return slimText({ ...slim, menus: [], rows: rows.length ? rows : [{ key: null, text: `(nothing on the screen says ${want.join(" or ")})` }] }, max);
}

/** What is different from `old`, the rows last told: {text, same, whole}. A screen that is mostly new is told whole. */
export function slimChange(old, now, max = MAX_SLIM) {
  if (!old || old.head !== now.head) return { text: slimText(now, max), whole: true, same: false };
  const had = new Map(old.rows.map((r) => [r.key ?? r.text, r.text])), has = new Set(now.rows.map((r) => r.key ?? r.text));
  const fresh = now.rows.filter((r) => had.get(r.key ?? r.text) !== r.text), gone = old.rows.filter((r) => r.key !== null && !has.has(r.key));
  if (!fresh.length && !gone.length) return { text: "nothing on the screen changed", same: true, whole: false };
  if (fresh.length > 12 && fresh.length > now.rows.length * 0.6) return { text: slimText(now, max), whole: true, same: false };
  const lines = [];
  if (fresh.length) lines.push("new or changed:", ...fresh.map((r) => r.text));
  if (gone.length) lines.push(gone.length > 14 ? `gone: ${gone.length} rows` : `gone: ${gone.map((r) => cut(r.text, 50)).join("; ")}`);
  return { text: cut(lines.join("\n"), max), same: false, whole: false };
}
