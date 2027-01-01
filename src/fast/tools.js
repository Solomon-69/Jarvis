// The tools of the deciding session that Jarvis keeps running out of sight. The same work as the channel's tools, said in far fewer
// words: every word here is read again at each step. What is rarely needed (Jarvis's own window, its options, marks on the screen,
// several pointers at once) is behind one tool, `own`, which gives its instructions when asked.
import { CHANNEL_TOOLS } from "../agent/channel-tools.js";
import { MAC_HELP } from "../agent/native-tools/mac.js";
import { MAC_FILES_HELP as FILES_DIRECT_HELP } from "../agent/native-tools/mac-files.js";
import { nativeTools } from "../agent/native-tools/index.js";

const S = (description) => ({ type: "string", ...(description && { description }) });
const obj = (properties, required = []) => ({ type: "object", properties, ...(required.length && { required }) });

/** What `own` leads to: topic -> the channel's tool. */
export const OWN = { settings: "open_settings", bar_size: "resize_bar", bar_place: "place_bar", options: "change_settings", help: "product_docs", mark: "mark_screen", pointers: "act_together", blocked_app: "open_blocked_app", mac: "mac", mac_files: "mac_files", slides: "slides", excel: "make_table", plan: "make_plan" };
// Whole jobs in one call, without the screen (agent/native-tools/), and how each is told here.
const JOBS = {
  files: "Files in the home folder: list, find (query), read a document, PDF, Excel, slides or whole folder as text, rename, move (zip: true zips the folder), make_folder, zip, unzip (one archive or a folder of them; names *.pdf: only those, all into to; counts pages), picture (turned, resized or another format, as a new file), append (text to the end of a text file), write (text as a new .txt, .docx, .html or .pdf, no app needed; the same letter to everybody in a list: ONE call, text with {Heading} or {Heading:0.00}, each: the list file, without: {Amount: '<50'}), change (words in text, Word or web files that are there, never write them anew; many files are ONE call: files [{file, changes}]).",
  run_command: "One of the Mac's own commands (program, args as a list; no shell): the fastest way to find files, make folders, copy, move, convert documents, and ask the Mac about itself.",
  new_note: "A new note; its first line is the title. ☐/☑ lines: a real checklist.",
  notes: "Find and read notes by words; add_to appends text to that note.",
  calendar: "List events from one day to another, or add one (alert, place and notes too).",
  reminders: "Add, change, list or complete reminders.",
  document: "A new document file: title, text, optional table; saved and opened.",
  textedit: "Write plain text or code in TextEdit, saved to save_path when given; a whole page with a table and text in one go: write_document with # Title, | cell | cell | rows (headings first, no dashes) and text, save_path ending in .rtf; or a table on a page: create_table, read_table, and edit_table for every change to it, also bold or coloured rows (style), never by clicks.",
  pages: "A new Pages document with this text.",
  numbers: "A new Numbers table from rows (create_table); read the open one; or sort it, add rows with sums and set cells, all in one edit_table.",
  keynote: "Change the chart on the current Keynote slide.",
  quicktime: "The open film: go to the first frame of a colour and pause (find_color), look at frames (sample_frames), jump to a second (seek).",
  check_dates: "Which events overlap. Always use it before saying whether dates clash.",
  calculate: "Exact sums: amounts by kind, or an expression.",
  mac_settings: "Open a page of System Settings (page), or set the sound volume.",
  system_appearance: "Dark or light mode.",
  remember: "Keep a wish for good (from now on, always, never, remember), or forget one. Without it the wish is gone after this conversation.",
  system_popup: "Read a pop-up in front of everything, or answer one of an app.",
  shortcuts: "Create, list or run Apple Shortcuts.",
  in_front: "One small thing in the app in front: scroll, tabs, back, reload, full screen, play, pause, zoom, undo.",
  close_opened: "Closes all you opened in this conversation (windows, tabs, Finder, apps) and nothing of the user's; for that always this, never one by one.",
  login: "A page or app the task needs wants the user signed in: says how this site is signed in to, or asks them once and remembers it.",
  sound_rule: "Do one thing whenever a sound is heard: \"when I clap, stop the music\". words: one plain command without thinking (press the space key, pause, press <exact button name>). Set it as soon as the thing it acts on is there.",
  hand_to_user: "A check that the user is human, or a sign-in code: hands the screen over and waits.",
};
const PARAM_CUT = 90;

/** A parameter list with its longest explanations cut short. */
function lean(schema) {
  if (Array.isArray(schema)) return schema.map(lean);
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(Object.entries(schema).map(([k, v]) => [k, k === "description" && typeof v === "string" && v.length > PARAM_CUT ? `${v.slice(0, PARAM_CUT).replace(/\s+\S*$/, "")}…` : lean(v)]));
}

export const ACT = {
  name: "act",
  description: `A whole job in one call: steps run in order and stop at the first that fails. Steps:
{open: "App"} or {open: "https://…"} (app: the browser; own tab; again: back to it) or {open: "App", search: "words"} or {open: "App", file: "~/x.pdf"}
{menu: "Edit > Find > Find…"} any command of the app's menus
{press: 12} or {press: "Send"} an element by its number or its name; a name is waited for up to 4 s, so later screens can be planned now. times: 6 presses it six times, {press: [14, 14, 19]} one after another; count: 2 double-clicks; button: "right" opens an item's menu (then press the entry by name); option: "Title" picks from a pop-up menu
{type: "text", into: "Search", replace: true} into and replace are optional; {type: "70%", into: "Dock Size"} sets a slider
{key: "cmd+shift+n"}, with repeat; {keys: ["up", "left"], repeat: 5} the row 5 times over; {scroll: {target: 5, direction: "down", pages: 1}}; {drag: {from: [x, y], to: [x, y]}}; {press: [x, y]} pixels of the last picture
{hold: "w+a", ms: 1500} keys held down together, any key, any time; {hold: [{key: "Up", at: 0, ms: 4000}, {key: "Left", at: 900, ms: 350}]} a run with its own times; in a game with a 3D view the same list turns it and presses the mouse, beside the keys: {look: [300, -40], at: 0, ms: 250} (right, down; try once how far 300 turns), {button: "left", at: 300, ms: 400}; click once into the game first, it then has the mouse; {keydown: "Up"} stays down until {keyup: true}
{save: {name: "Letter.txt", folder: "~/Desktop"}} the save panel; {save_pdf: {doc, name, folder}} a window as a PDF; {choose: "~/a.pdf"} an open or upload panel; {keys: "shift+3 pad:500 cmd+k"} keys in a row (pad: on the number pad, then Enter)
{wait: {ax_contains: "text"}} or {ax_absent: "text"}; {follow: [x, y]} presses that point, then what looks like it, wherever it is next (jumping targets, boxes alike), times: 30 if said; {watch: [x, y, w, h], press: true, times: 50} presses what lights up there, in its order, round after round (until: "row 8", "level 8" or "score 15" ends it there); {play: "number memory", until: "level 8"} (8 passed) plays such a game from its start button on, {play: "simon", until: "row 8"} one with lights to repeat; {when: [x, y]} presses it the moment it looks different; {each: [x, y, w, h], press: {"seen": "Old", "new": "New"}, times: 200} reads what is shown there, one thing after another, and presses what belongs to it (also {"red|pink": [x, y], "else": …}); {read: "Height|First ascent"} the rows of the page or window with these words, waited for: open several pages and read each of them in one act
{look_up: {names: ["K2", "Denali"], facts: ["height", "first ascent"]}} the same facts of several things at once: a search for each, for hours and prices ("opening hours in May", "child price") also its own site; site: "wikipedia" opens the articles; also weather
{look_up: {pages: ["https://…", "https://…"], facts: ["opening hours", "child price"]}} up to 8 pages by addresses you have seen (never guessed: use names), at once; their tabs close again (keep: true if the user wants them open). Never read pages one after another
{as: "box", do: [{key: "r"}, {drag: {from: "$1", to: "$2"}}, {type: "$3"}]} names a row of steps (any free word), and {box: [[x, y], [x, y], "Fridge"]} does it with these values, as often as you like, in later acts too: the quick way for whatever is done three times or more alike (shapes, labels, cards, form rows, files)
{draw: [[[x, y], …], …]} lines with the real pen, only for a drawing asked for; {shift: {target, by, px_per_unit}} moves a clip or slider
A step with app: "Other" goes on in that app. say: your final words, shown if every step worked. why (last, only when you guess or judge): your thought and next move, 12 words.`,
  inputSchema: obj({ app: S("name or bundle id; the app in front when left out"), steps: { type: "array", items: { type: "object" } }, say: S(), why: S(), until: obj({ ax_contains: S(), ax_absent: S() }), picture: { type: "boolean", description: "also return a picture" }, front: { type: "boolean" } }, ["steps"]),
};
export const OBSERVE = {
  name: "observe",
  description: "Read an app's window: what can be pressed or typed in, by number, and its text. find: only rows with a word (\"a|b\"). picture: only when text is not enough (drawings, images, layout).",
  inputSchema: obj({ app: S("the app in front when left out"), find: S(), picture: { type: "boolean" } }),
};
const REPLY = { name: "reply", description: "Your answer to the user; ends the task. done: false when any part was not done, and text says which.", inputSchema: obj({ text: S(), done: { type: "boolean" }, pages: { type: "string", enum: ["close", "keep"], description: "web pages you opened: close (only read for this) or keep (the user wants them)" } }, ["text"]) };
const OWN_TOOL = { name: "own", description: `Jarvis itself, and rare things. topic: settings (its window), options (its language, shortcuts, voice), bar_size, bar_place, help (questions about Jarvis), mark (point at things on the screen), pointers (2-5 jobs at the same time), blocked_app (open an app macOS blocked), mac (battery, disk, IP, open apps, windows side by side, press an app's menu bar icon, desktops, Dock, screenshots, clipboard, Wi-Fi, lock), mac_files (copy, bin, tag, size, sort a folder by kind, year, month, join PDFs, doubles, compare folders, text of a picture, cut out its subject), slides (every presentation: designed, with photos, in seconds), excel (makes an Excel file, changes cells of one or adds rows without opening it, makes one list of several and names what contradicts, turns a list in a file into a table by rules: sorted, doubles out, sums, summed up by group and month. Never type out lines that stand in a file), plan (timetable, rota, seating: finds one that keeps all rules, never work it out yourself). Without args it answers how to use the topic.`,
  inputSchema: obj({ topic: { type: "string", enum: Object.keys(OWN) }, args: { type: "object" } }, ["topic"]) };

// These do something: the final words can come with the call (agent/delegate.js withSay), which saves a round.
const DOES = new Set(["new_note", "calendar", "reminders", "document", "textedit", "pages", "numbers", "files", "notes", "keynote", "mac_settings", "system_appearance", "system_popup", "shortcuts", "in_front", "remember", "close_opened"]);
const withSay = (name, schema) => (DOES.has(name) ? { ...schema, properties: { ...schema.properties, say: { type: "string" } } } : schema);

let made = null;
export function fastTools() {
  if (made) return made;
  const byName = new Map(nativeTools().map((t) => [t.function.name, t.function]));
  const jobs = Object.entries(JOBS).filter(([n]) => byName.has(n)).map(([name, description]) => ({ name, description, inputSchema: withSay(name, lean(byName.get(name).parameters)) }));
  return (made = [ACT, OBSERVE, ...jobs, OWN_TOOL, REPLY]);
}
export const isFastTool = (name) => fastTools().some((t) => t.name === name);
export const fastNames = () => fastTools().map((t) => t.name);

/** How a topic of `own` is used: the full words of the tool behind it. */
export function ownHelp(topic) {
  const name = OWN[topic];
  if (name === "mac") return MAC_HELP;
  if (name === "mac_files") return FILES_DIRECT_HELP;
  const t = CHANNEL_TOOLS.find((x) => x.name === name) ?? nativeTools().map((x) => x.function).find((f) => f.name === name);
  return t ? `${t.description}\nargs: ${JSON.stringify(t.inputSchema ?? t.parameters)}` : `error: no topic ${topic}`;
}
