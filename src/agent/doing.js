// What is being done this moment, in a few words, for the pill at the orb: "Opening Photos", "Clicking Save", "Typing". It changes with every
// action. Made from the call itself, never by a model: it is there before the action is. "{app}" is left for the app to fill in with the
// name people know. Words written into something are not repeated: they could be private. A phrase is always whole: a name of more than two
// words, or a long one, is left out ("Searching YouTube", not "Searching YouTube for cheap flights to…"), so nothing of the request stands there.
const LONG = 20;
const ENDS = new Set(["done", "failed"]);
const SECRET = /[@\d]{4,}|[€$£]/;
/** A name short enough to stand whole in the pill, else "". */
const short = (s, n = LONG) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length <= n && t.split(" ").length <= 2 && !SECRET.test(t) ? t : ""; };
/** "Clicking Save", or without the name what `else` says. */
const withName = (verb, name, otherwise = verb, after = "") => { const n = short(name); return n ? `${verb} ${n}${after}` : otherwise; };
const big = (s) => String(s ?? "").replace(/^\p{Ll}/u, (c) => c.toUpperCase());
const SITES = { youtube: "YouTube", github: "GitHub", linkedin: "LinkedIn", tiktok: "TikTok", chatgpt: "ChatGPT", ebay: "eBay", paypal: "PayPal", imdb: "IMDb", bbc: "BBC", ycombinator: "Hacker News", python: "Python" };

/** "https://www.youtube.com/results?search_query=piano" -> { site: "YouTube", search: "piano" } */
export function placeOf(url) {
  try {
    const u = new URL(/^[a-z]+:/i.test(url) ? url : `https://${url}`), parts = u.hostname.replace(/^www\./, "").split(".");
    const own = parts.length > 2 && parts.at(-2).length <= 3 ? parts.at(-3) : parts.at(-2) ?? parts[0];
    const search = u.searchParams.get("search_query") ?? u.searchParams.get("q") ?? u.searchParams.get("search") ?? u.searchParams.get("query") ?? (/\/maps\/search\/([^/]+)/.exec(u.pathname)?.[1] ?? "");
    return { site: SITES[own] ?? big(own), search: decodeURIComponent(search).replace(/\+/g, " ").trim() };
  } catch { return null; }
}
const goes = (url) => { const p = placeOf(url); return !p?.site ? "Opening a page" : p.search ? withName("Searching", p.site, "Searching the web") : withName("Opening", p.site, "Opening a page"); };

const IN_FRONT = { scroll_down: "Scrolling down", scroll_up: "Scrolling up", back: "Going back", forward: "Going forward", new_tab: "Opening a new tab", close_tab: "Closing the tab", reopen_tab: "Reopening the tab", next_tab: "Next tab", previous_tab: "Previous tab",
  play: "Pressing play", pause: "Pausing", full_screen: "Going full screen", leave_full_screen: "Leaving full screen", zoom_in: "Zooming in", zoom_out: "Zooming out", copy: "Copying", paste: "Pasting", undo: "Undoing", redo: "Redoing", save: "Saving", reload: "Reloading", select_all: "Selecting everything", find: "Searching the page" };
const MAC = { brightness: "Changing the brightness", hide: "Hiding", quit: "Closing", lock: "Locking the Mac", sleep: "Putting the Mac to sleep", screenshot: "Taking a screenshot", arrange: "Arranging the windows", windows: "Arranging the windows", minimise: "Putting windows away", minimize: "Putting windows away" };
const FILES = { change: "Writing in the file", write: "Writing a file", list: "Looking in", find: "Searching", read: "Reading", rename: "Renaming files", move: "Moving files", make_folder: "Making a folder", read_pdf: "Reading a PDF", zip: "Making a zip", picture: "Changing the picture", append: "Writing in the file" };
const REMINDERS = { add: "Adding a reminder", list: "Looking at the reminders", complete: "Ticking the reminder off", make_list: "Making a list" };
const CALENDAR = { list: "Looking at the calendar", add: "Adding an event", change: "Changing the event", delete: "Removing the event" };
const COMMANDS = { mdfind: "Finding files", find: "Finding files", ls: "Looking in a folder", grep: "Searching files", mkdir: "Making a folder", cp: "Copying", mv: "Moving files", ditto: "Making a zip", unzip: "Unpacking", sips: "Changing the picture", textutil: "Converting the document", open: "Opening it", shortcuts: "Running a shortcut" };
const folder = (p) => big(String(p ?? "").replace(/\/+$/, "").split("/").pop().replace(/^~$/, "your folder")) || "your files";
const NTH = ["", "first", "second", "third", "fourth", "fifth"];

const TOOLS = {
  open_app: (a) => (a.url ? goes(a.url) : a.file ? "Opening a file" : "Opening {app}"),
  show_app: (a) => (a.app === "browser" ? "Opening the browser" : "Opening {app}"),
  quit_app: () => "Closing {app}",
  web_go: (a) => goes(a.url), search_tab: (a) => goes(a.url), app_web: (a) => withName("Opening", a.name, "Opening a page"),
  show_place: (a) => (a.map ? withName("Finding", a.map, "Finding the place") : a.folder ? withName("Opening", folder(a.folder), "Opening a folder") : "Opening it"),
  pick_result: (a) => `Opening the ${NTH[a.n] ?? `${a.n}th`} result`,
  first_rule: (a) => { const m = /^(?:click|press|choose|select|open|go to)(?: on)?(?: the)? (.+?)(?: \(https?:.*\))?$/i.exec(a.act ?? ""); return m && /^(?:open|go to)/i.test(a.act) ? withName("Opening", m[1], "Opening a page") : withName("Clicking", m?.[1]); },
  press_here: (a) => withName("Clicking", a.name), press_named: (a) => (a.on === undefined ? withName("Clicking", a.name) : withName("Turning", a.name, a.on ? "Turning it on" : "Turning it off", a.on ? " on" : " off")),
  close_opened: () => "Closing what I opened",
  play_game: () => "Playing", race: () => "Driving in PolyTrack", tiles: () => "Playing 2048", draw_picture: (a) => withName("Drawing", a.subject, "Drawing"), save_pdf: () => "Saving a PDF", krillion: () => "Finding the rarest answers", geo: (a) => (a.play ? "Opening GeoGuessr" : PLAYING), two_windows: () => "Placing two windows", look_up: (a) => withName("Looking up", [a.names].flat()[0], "Looking that up"),
  which_ones: (a) => ({ close: "Closing them", reload: "Reloading", show: "Going there" })[a.steps?.at(-1)?.do] ?? "Closing them",
  in_front: (a) => IN_FRONT[a.action] ?? "Working",
  mac_settings: (a) => (a.page ? withName("Opening", big(a.page), "Opening Settings", " settings") : /^(?:mute|0)$/.test(a.volume) ? "Turning the sound off" : a.volume === "read" ? "Looking at the volume" : "Changing the volume"),
  mac: (a) => (a.do === "close_all" && a.only ? withName("Closing", a.only.length === 1 ? a.only[0] : "", "Closing them") : /^(?:hide|quit)$/.test(a.do) && a.app ? `${MAC[a.do]} {app}` : MAC[a.do] ?? "Changing a setting"),
  mac_files: (a) => big(FILES[a.do] ?? "Working on files"),
  files: (a) => (["list", "find"].includes(a.action) ? withName(FILES[a.action], folder(a.path), "Looking for files") : a.action === "read" ? "Reading a file" : FILES[a.action] ?? "Working on files"),
  new_note: () => "Writing a note", notes: (a) => (a.add_to ? "Writing in the note" : "Looking in Notes"), reminders: (a) => REMINDERS[a.action] ?? "Reminders", calendar: (a) => CALENDAR[a.action] ?? "Calendar",
  document: () => "Writing a document", slides: () => "Making the slides", calculate: () => "Working it out", check_dates: () => "Checking the dates", shortcuts: (a) => (a.name ? withName("Running", a.name, "Running a shortcut") : "Looking at Shortcuts"),
  numbers: () => "Working in Numbers", pages: () => "Writing in Pages", textedit: () => "Writing in TextEdit", keynote: () => "Working in Keynote", quicktime: () => "Working on the video",
  system_appearance: () => "Changing the look", system_popup: () => "Answering a box", open_blocked_app: () => "Opening {app}", remember: () => "Remembering that", login: () => "Signing in", hand_to_user: () => "Your turn",
  open_settings: () => "Opening Settings", resize_bar: () => "Changing the bar", place_bar: () => "Moving the bar", change_settings: () => "Changing a setting", product_docs: () => "Looking that up", mark_screen: () => "Showing you",
  own_answer: () => "Thinking",
  onshape_model: (a) => (a.change ? "Changing the model" : "Building the model"),
  sound_rule: (a) => (a.add ? "Listening for the sound" : a.drop ? "No longer listening for it" : null),
  observe: (a) => (a.app ? "Looking at {app}" : "Looking at the screen"), run_command: (a) => COMMANDS[a.program] ?? "Running a command",
};

/** For a call as it begins, or null when its steps say it themselves (act) or it is no action (web_there). */
export function doingTool(name, args = {}) {
  try { return TOOLS[name]?.(args ?? {}) || null; } catch { return null; }
}

const STEPS = { click: "Clicking", double_click: "Double-clicking", right_click: "Right-clicking", press: "Clicking", type: "Typing", fill: "Filling in the sheet", key: "Pressing keys", scroll: "Scrolling", drag: "Dragging", draw: "Drawing", menu: "Choosing", hover: "Pointing", move: "Pointing", wait: "Waiting", open: "Opening", quit: "Closing {app}", select: "Choosing", window: "Arranging the window" };
const NAMELESS = /^(?:element \d+|\d+(?:[, ]+\d+)*|$)/;
/** For one step of an app: "Clicking Save". */
export function doingStep({ action, label, app } = {}) {
  const kind = String(action ?? "").toLowerCase(), verb = STEPS[kind] ?? big(kind.replace(/_/g, " ")), what = String(label ?? "").trim();
  if (["type", "fill"].includes(kind)) return app ? `${verb.split(" in ")[0]} in {app}` : verb;
  if (["click", "press", "double_click", "right_click", "menu", "select", "hover"].includes(kind) && !NAMELESS.test(what)) return withName(verb, what.replace(/^["“]|["”]$/g, ""));
  return verb ? (app && !verb.includes("{app}") ? `${verb} in {app}` : verb) : null;
}

/** Between two moves of a game nothing is done but thinking: the words of the last move would be untrue then (29 Dec 2026). */
export const PLAYING = "Playing GeoGuessr";
const BETWEEN = { geo: PLAYING };
/** The words of a move inside a tool, told when that move begins. */
export const nowDoing = (emit, name, words) => emit?.({ type: "live", name, state: "now", doing: words });

/** An event with the words for it, if it has any. The end of a tool takes them away again: empty words, or what goes on between its moves. */
export function withDoing(e) {
  if (e.type === "tool" && ENDS.has(e.state)) return { ...e, doing: BETWEEN[e.name] ?? "" };
  const words = e.type === "step" ? doingStep(e) : e.type === "tool" || e.type === "live" ? (e.state === "started" ? doingTool(e.name, e.args) : null) : null;
  return words ? { ...e, doing: words, ...(!e.app && e.args?.app && words.includes("{app}") && { app: e.args.app }) } : e;
}
