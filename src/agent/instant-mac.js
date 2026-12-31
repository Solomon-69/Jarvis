// More requests that need no model: what the Mac does by one command (native-tools/mac.js, mac-files.js), said the way people say it.
// Each row is a whole sentence -> the call. A sentence no row takes whole goes on to the brain, so nothing is guessed from half a match.
// `it`, `that copy` and `the folder` stay as words here: the tool knows what was worked on last (subject.js) and says when it does not.
import { systemPlan } from "./instant-system.js";
import { wantsRace } from "./native-tools/race.js";
import { finishCall } from "./native-tools/race-name.js";
import { wantsTiles } from "./native-tools/tiles.js";
import { wantsDrawing } from "../drawing/words.js";
import { folderWords } from "./folder-words.js";
import { convert, zoneOf } from "./native-tools/places.js";

const cc = (what, state) => mac("control", { what: String(what).toLowerCase(), state: String(state).toLowerCase() });
const mac = (what, more = {}) => ({ name: "mac", args: { do: what, ...more } });
const file = (what, more = {}) => ({ name: "mac_files", args: { do: what, ...more } });
const front = (action, more = {}) => ({ name: "in_front", args: { action, ...more } });
const pane = (page) => ({ name: "mac_settings", args: { page } });
const bare = (s) => String(s ?? "").trim().replace(/^["“”']+|["“”']+$/g, "").trim();
const thing = (s) => bare(s).replace(/^(?:the|my)\s+(?=\S+\.\w{2,4}$)/i, "").replace(/^(?:the )?file (?:called |named )?/i, "");
const lower = (s) => s.toLowerCase();
const sideOf = (s) => (/centre|center|middle/i.test(s) ? "centre" : lower(s));

/** [pattern, (match, find) => call | [calls] | null] */
const ROWS = [
  [/^.+$/, (m) => { const args = finishCall(m.input); return args ? [{ name: "race", args }] : null; }], // "finish the race in PolyTrack", and the name after it
  // What the Mac knows about itself.
  [/^(?:what|which) apps (?:are|have i got) (?:open|running)(?: right now)?$|^what(?:'s| is) (?:open|running)$/, () => mac("running")],
  [/^how much (?:battery|charge)(?: (?:is (?:there|left)|do i have|have i got))?(?: left)?$|^(?:what(?:'s| is) (?:my|the) )?battery(?: level| percentage)?$/, () => mac("battery")],
  [/^how (?:much (?:disk |storage |free )?space (?:is (?:left|free)|do i have(?: left)?|have i got)|full is (?:my|the) (?:disk|mac|drive|storage))$/, () => mac("storage")],
  [/^what(?:'s| is) my (?:local )?ip(?: address)?$/, () => mac("address")],
  [/^(?:what|which) mac is this$|^about this mac$|^what(?:'s| is) my mac$/, () => mac("about")],
  [/^what(?:'s| is) (?:using|taking) (?:the )?most (?:of )?(?:the |my )?(?:cpu|processor|power)$/, () => mac("busiest")],
  [/^(?:show|what(?:'s| is)|tell me)(?: me)? my trackpad speed$/, () => mac("setup", { what: "trackpad" })],
  [/^(?:show|what(?:'s| is)|tell me)(?: me)? my default browser$/, () => mac("setup", { what: "browser" })],
  [/^(?:show(?: me)? )?what (?:opens|starts) (?:at|on) (?:login|startup|start up)$/, () => mac("setup", { what: "login" })],
  [/^what(?:'s| is) (?:the time|time is it) in (.+)$|^what time is it in (.+)$/, (m) => (zoneOf(m[1] ?? m[2]) ? mac("time", { place: m[1] ?? m[2] }) : null)],
  [/^what(?:'s| is) on (?:my|the) clipboard$|^read (?:me )?(?:my|the) clipboard$/, () => mac("clipboard")],
  [/^(?:set|put|turn) (?:up |down )?(?:the |my )?(?:screen )?brightness (?:up |down )?to (\d{1,3})(?: ?%| percent)?$/, (m) => mac("brightness", { to: m[1] })],
  [/^(?:turn |put )?(?:the |my )?(?:screen )?brightness (up|down)$|^(?:turn|put) (up|down) (?:the |my )?(?:screen )?brightness$|^(?:make )?(?:the |my )?screen (brighter|darker|dimmer)$/, (m) => mac("brightness", { to: /up|brighter/i.test(m[1] ?? m[2] ?? m[3]) ? "up" : "down" })],
  [/^(?:(?:play|skip to) the )?(next|previous|last) (?:song|track)$|^(skip) (?:this |the )?(?:song|track)$/, (m) => mac("music", { key: /next|skip/i.test(m[1] ?? m[2]) ? "next" : "previous" })],
  [/^(pause|stop|resume|play) (?:the |my )?(?:music|song|track)$/, (m) => mac("music", { key: /pause|stop/i.test(m[1]) ? "pause" : "play" })],
  [/^(?:replace|change) (?:every |all (?:the )?)?["“]?(.{1,60}?)["”]? (?:with|to|by) ["“]?(.{1,60}?)["”]?(?: everywhere)?$/, (m) => (/^replace\b/i.test(m.input) || /["“]/.test(m.input) ? mac("replace", { find: bare(m[1]), with: bare(m[2]) }) : null)],
  // A racing game with a plan of its own (native-tools/race.js); anything it does not know goes to the AI.
  [/^(?:please |can you |could you |now )*(?:(?:play|drive|race|start|open|launch|do)\b.*)?\bpol(?:y|ly|lie) ?tracks?\b.*$/, (m) => (wantsRace(m.input) ? [{ name: "race", args: {} }] : null)],
  // 2048, by its own player (native-tools/tiles.js).
  [/^.*\b(?:draw|drew|draws|drawn|drawers?|drawed|paint|sketch|drawing|painting|illustration|portrait|artwork|picture|image)\b.*$/i, (m) => { const w = wantsDrawing(m.input); return w ? [{ name: "draw_picture", args: w }] : null; }],
  [/^.*\b2048\b.*$/, (m) => { const w = wantsTiles(m.input); return w ? [{ name: "tiles", args: w }] : null; }],
  // Apps and windows.
  [/^hide (?:everything|all) else$|^hide (?:all (?:the )?)?other (?:apps|windows)$/, () => mac("hide", { others: true })],
  [/^hide (?!the |this|that|it|my )(.+)$/, (m, find) => { const app = find(m[1]); return app ? mac("hide", { app }) : null; }],
  [/^force[- ]quit (.+)$/, (m, find) => { const app = find(m[1]); return app ? mac("force_quit", { app }) : null; }],
  [/^(?:open|show)(?: me)?(?: the)? (?:settings|preferences) (?:for|of|in) (.+)$/, (m, find) => { const app = find(m[1]); return app ? [{ name: "open_app", args: { app } }, front("app_settings", { app })] : null; }],
  [/^(?:show|open)(?: me)?(?: all)? my apps$|^show (?:me )?all (?:the )?apps$/, () => mac("views", { view: "apps" })],
  [/^(?:put|move|place|snap) (.+?) (?:on|to|in) (?:the )?(left|right)(?: (?:side|half))?(?: of (?:the|my) screen)?,? (?:and )?(?:put |move )?(.+?) (?:on|to|in) (?:the )?(left|right)(?: (?:side|half))?(?: of (?:the|my) screen)?$/, (m, find) => {
    const a = find(m[1]), b = find(m[3]);
    return a && b && m[2] !== m[4] ? [...[a, b].map((app) => ({ name: "open_app", args: { app } })), mac("arrange", { [lower(m[2])]: a, [lower(m[4])]: b })] : null;
  }],
  [/^(?:(?:open|put|show(?: me)?|place|move) )?(.+?),? (?:and )?(?:the )?(.+?),? and (.+?) (?:side by side|next to each other|beside each other)$/, (m, find) => { const all = [m[1], m[2], m[3]].map((a) => find(a)); return all.every(Boolean) && new Set(all).size === 3 ? [...all.map((app) => ({ name: "open_app", args: { app } })), mac("arrange", { left: all[0], middle: all[1], right: all[2] })] : null; }],
  [/^(?:(?:open|put|show(?: me)?|place|move|split ?screen(?: with| between)?) )?(.+?) (?:and|with|next to|beside|alongside) (.+?)(?: side by side| next to each other| beside each other| in split ?screen| in split ?view)?$/, (m, find, all) => { if (!/\b(?:side by side|next to|beside|alongside|split ?(?:screen|view))\b/i.test(all ?? m[0])) return null; const a = find(m[1]), b = find(m[2]); return a && b && a !== b ? [...[a, b].map((app) => ({ name: "open_app", args: { app } })), mac("arrange", { left: a, right: b })] : null; }],
  [/^(?:make|let) (.+?) fill the screen$/, (m, find) => { const app = /^(?:this|it|this window|the window)$/i.test(m[1]) ? undefined : find(m[1]); return app === null ? null : mac("arrange", { place: "fill", ...(app && { app }) }); }],
  [/^(?:put|move|snap) (?:this|it|this window|the window) (?:on|to|in) the (left|right|centre|center|middle)$|^(centre|center) (?:this|the)(?: window)?$/, (m) => mac("arrange", { place: sideOf(m[1] ?? m[2]) })],
  [/^(?:put|make|move|snap|let) (?:the )?(.+?)(?: window)? (?:fill |take |on |to |in |onto )(?:up )?(?:the )?(left|right)(?: half| side)?(?: of (?:the|my) screen)?$/, (m, find) => { const app = find(m[1]); return app ? [{ name: "open_app", args: { app } }, mac("arrange", { app, place: lower(m[2]) })] : null; }],
  [/^(?:put|move|snap|place) (?:the )?(.+?)(?: window)? (?:in|to) the (?:centre|center|middle)(?: of (?:the|my) screen)?$/, (m, find) => { const app = find(m[1]); return app ? [{ name: "open_app", args: { app } }, mac("arrange", { app, place: "centre" })] : null; }],
  [/^zoom (in|out) (?:in|on) (.+)$/, (m, find) => { const app = find(m[2]); return app ? [{ name: "open_app", args: { app } }, front(`zoom_${lower(m[1])}`)] : null; }],
  [/^(?:which|what) (?:windows|apps)(?: do i have| are| have i got)?(?: currently)? open(?: right now| now)?$|^(?:which|what) (?:windows|apps) are (?:open|running)(?: right now| now)?$|^list (?:my |the |all )?open (?:windows|apps)$/, () => mac("open_now")],
  [/^show (?:me )?all (?:the |my )?windows$|^(?:open )?mission control$/, () => mac("views")],
  [/^show (?:me )?(?:my|the) desktop$/, () => mac("views", { view: "desktop" })],
  [/^(?:go (?:back )?to |switch (?:back )?to |show )?(?:the |my )?(next|previous|last) (?:desktop|space)$/, (m) => mac("desktop", { to: /^next/i.test(m[1]) ? "next" : "previous" })],
  [/^(?:make|create|add|open) (?:me )?(?:a |another )?(?:new )?(?:desktop|space)$/, () => mac("desktop", { to: "new" })],
  [/^(?:remove|close|delete) (?:the |that |this |the last )?(?:new )?(?:desktop|space)$/, () => mac("desktop", { to: "remove" })],
  [/^(?:clear|remove|erase|hide|wipe|take away) (?:all )?(?:the |those |these |your |my )?(?:drawings?|marks?|marking|arrows?|red (?:box|ring|circle|marks?))(?: (?:on|from) (?:the|my) screen)?$/, () => ({ name: "mark_screen", args: { shape: "clear" } })],
  [/^close (?:that|this|the) (?:dock )?menu$/, () => mac("views", { view: "menu" })],
  [/^(?:close|leave|exit) (?:mission control|(?:that|this|the) (?:over)?view)$/, () => mac("views", { view: "close" })],
  [/^(?:show|open) (?:me )?(?:the )?(.+?)(?:'s|’s)? dock menu$/, (m, find) => { const app = find(m[1]); return app ? mac("dock_menu", { app }) : null; }],
  [/^(?:go to |show )?(?:the )?next (.+?) window$/, (m, find) => { const app = find(m[1]); return app ? mac("next_window", { app }) : null; }],
  [/^(?:the )?next window$/, () => mac("next_window")],
  // Switches.
  [/^(?:turn |switch )?(?:the )?stage manager (on|off)$|^turn (on|off) stage manager$|^turn stage manager (on|off)$/, (m) => mac("stage_manager", { state: lower(m[1] ?? m[2] ?? m[3]) })],
  [/^(hide|show) (?:the )?dock$/, (m) => mac("dock", { state: /^hide/i.test(m[1]) ? "on" : "off" })],
  [/^(show|hide) (?:the )?hidden files$/, (m) => mac("hidden_files", { state: /^show/i.test(m[1]) ? "on" : "off" })],
  // The menu bar.
  [/^(?:open|show)(?: me)? the (.{2,24}?) menu$/, (m) => mac("views", { view: "open_menu", name: m[1] })],
  [/^(?:what|which)(?: apps?| icons?)? (?:are |is |have (?:an )?icons? )?(?:there )?in (?:my|the) menu bar$|^(?:show|list)(?: me)? (?:the |my )?menu bar (?:icons|apps)$/, () => mac("menu_icon")],
  [/^(?:open|show)(?: me)? (?:the )?(.{2,30}?)(?:'s)? (?:menu|icon)(?: in| from)? (?:the |my )?menu bar$|^open (.{2,30}?) (?:in|from) (?:the |my )?menu bar$/, (m) => mac("menu_icon", { app: m[1] ?? m[2], keep: true })],
  [/^(?:now )?(?:turn|switch) (on|off) (?:the )?low power(?: mode)?(?: again| off again| there)*$|^(?:now )?(?:turn|switch) (?:the )?low power(?: mode)? (on|off)(?: again| there)*$/, (m) => mac("menu_icon", { app: "Battery", choose: "Low Power", want: lower(m[1] ?? m[2]) })],
  // Control Center.
  [/^(?:please )?(?:turn|switch|put) (on|off) (?:the |my )?(wi-?fi|bluetooth|air ?drop|dark mode|stage manager|do not disturb|focus|night shift|true tone)$/, (m) => cc(m[2], m[1])],
  [/^(?:please )?(?:(?:turn|switch|put) )?(?:the |my )?(wi-?fi|bluetooth|air ?drop|dark mode|stage manager|do not disturb|focus|night shift|true tone) (?:to )?(on|off)$/, (m) => cc(m[1], m[2])],
  [/^(?:turn|switch) (?:the |my )?(wi-?fi|bluetooth) off and (?:straight |right )?(?:back )?on(?: again)?$/, (m) => mac("control", { what: lower(m[1]), state: "cycle" })],
  [/^(?:switch to |go to |use |turn on )?(light|dark) mode(?: please)?$/, (m) => cc("dark mode", lower(m[1]) === "dark" ? "on" : "off")],
  [/^is (?:the |my )?(wi-?fi|bluetooth|air ?drop|dark mode|stage manager|night shift|true tone) on$/, (m) => mac("control", { what: lower(m[1]), state: "look" })],
  [/^(?:set|put|turn|switch|make) (?:my )?air ?drop (?:to |on (?:for )?)(everyone|contacts only|my contacts|contacts)$/, (m) => mac("control", { what: "airdrop", choose: /every/i.test(m[1]) ? "Everyone" : "Contacts Only" })],
  [/^(?:show|list|what)(?: me)? (?:the |my )?(wi-?fi networks|bluetooth devices)(?: are there)?$/, (m) => mac("control", { what: /wi/i.test(m[1]) ? "wi-fi" : "bluetooth", show: true })],
  [/^(?:set|put|turn) (?:up |down )?(?:the |my )?keyboard (?:light|brightness|backlight) (?:up |down )?to (\d{1,3})(?: ?%| percent)?$/, (m) => mac("control", { what: "keyboard light", to: m[1] })],
  [/^turn (?:the )?wi-?fi off and (?:straight |right )?back on(?:, as one script)?$/, () => mac("wifi", { state: "cycle" })],
  [/^turn (?:the )?wi-?fi on$|^turn on (?:the )?wi-?fi$/, () => mac("wifi", { state: "on" })],
  [/^turn on (?:do not disturb|focus)(?:,? (?:and )?then (?:turn it )?off(?: again)?)$/, () => mac("focus", { state: "cycle" })],
  [/^(?:turn |switch )?(on|off) (?:do not disturb|focus)$|^(?:turn |switch )?(?:do not disturb|focus) (on|off)$/, (m) => mac("focus", { state: lower(m[1] ?? m[2]) })],
  [/^keep (?:my |the |this )?(?:mac|computer|screen) (?:awake|on) for (\d+) (minutes?|hours?)$/, (m) => mac("keep_awake", { minutes: Number(m[1]) * (/^h/i.test(m[2]) ? 60 : 1) })],
  [/^(?:let (?:my |the )?mac sleep again|stop keeping (?:my |the )?mac awake)$/, () => mac("keep_awake", { off: true })],
  [/^start (?:the |my )?screen ?saver$/, () => mac("sleep", { what: "saver" })],
  [/^turn (?:the |my )?(?:screen|display) off$|^turn off (?:the |my )?(?:screen|display)$/, () => mac("sleep", { what: "display" })],
  [/^lock (?:my |the )?(?:mac|screen|computer)$/, () => mac("sleep", { what: "lock" })],
  [/^(?:sleep (?:my |the )?mac|put (?:my |the )?mac to sleep)$/, () => mac("sleep", { what: "mac" })],
  [/^(?:show|open)(?: me)?(?: the| my)? bluetooth(?: devices)?$/, () => pane("bluetooth")],
  [/^(?:find|show me) the (.+?) settings?$/, (m) => ({ pane: m[1] })],
  [/^check for (?:software )?updates$/, () => pane("software update")],
  [/^(?:open|show)(?: me)? the emoji (?:picker|keyboard)$/, () => mac("emoji")],
  // Screenshots.
  [/^(?:take a )?screenshot(?: (?:the |my )?(?:whole |entire )?screen)?$/, () => mac("screenshot")],
  [/^(?:take a )?screenshot (?:of )?(?:this|the) window$/, () => mac("screenshot", { part: "window" })],
  [/^(?:take a )?screenshot (?:of )?the (top|bottom|left|right) half(?: of (?:the|my) screen)?$/, (m) => mac("screenshot", { part: lower(m[1]) })],
  [/^(?:take a )?screenshot to (?:the |my )?clipboard$/, () => mac("screenshot", { part: "clipboard" })],
  [/^record (\d+) seconds of (?:the |my )?screen$|^record (?:the |my )?screen for (\d+) seconds$/, (m) => mac("screenshot", { part: "movie", seconds: Number(m[1] ?? m[2]) })],
  // Files.
  [/^(.*\bfolder\b.*)$/, (m) => { const f = folderWords(m[1]); return f && file("make_folder", f); }],
  [/^(?:make|create) (?:a |me a )?(?:new )?(?:text )?file (?:called|named) (.+?)(?: (?:in|on) (.+))?$/, (m) => file("make_file", { name: bare(m[1]), ...(m[2] && { in: bare(m[2]) }) })],
  [/^rename (.+?) to (.+)$/, (m) => file("rename", { path: thing(m[1]), name: bare(m[2]) })],
  [/^copy (it|this file|that file|.+\.\w{2,4}) to (?:the |my )?(.+)$/, (m) => (/clipboard/i.test(m[2]) ? null : file("copy", { path: thing(m[1]), to: bare(m[2]) }))],
  [/^move (it|this file|that file|(?:the|that) copy|.+\.\w{2,4}) back$/, (m) => file("move", { path: thing(m[1]), to: "back" })],
  [/^move (it|this file|that file|(?:the|that) copy|.+\.\w{2,4}) to (?:the |my )?(desktop|documents|downloads|.+ folder)$/, (m) => file("move", { path: thing(m[1]), to: bare(m[2]) })],
  [/^duplicate (it|this|this file|that file|.+\.\w{2,4})$/, (m) => file("copy", { path: thing(m[1]) })],
  [/^(?:bin|trash|delete) (that copy|the copy|that file|this file|.+\.\w{2,4})$/, (m) => file("bin", { path: thing(m[1]) })],
  [/^(?:put (?:it|that|that file) back|undo (?:the )?(?:bin|trash|delete))$/, () => file("put_back")],
  [/^zip (?:up )?(it|this|the folder|that folder|.+\.\w{2,4})$/, (m) => file("zip", { path: thing(m[1]) })],
  [/^unzip (it|this|that|.+\.zip)$/, (m) => file("unzip", { path: thing(m[1]) })],
  [/^find the file (?:that says|with|containing) (.+)$/, (m) => file("search", { query: bare(m[1]), inside: true })],
  [/^find (?:the file |the folder )?([\w-]*\d[\w-]*|[\w-]+\.\w{2,4})$/, (m) => file("search", { query: bare(m[1]) })],
  [/^(?:preview|quick ?look(?: at)?) (it|this|that|this file|.+\.\w{2,4})$/, (m) => file("preview", { path: thing(m[1]) })],
  [/^how big is (it|this|that|this file|that file|that folder|this folder|the folder|.+\.\w{2,4})$/, (m) => file("size", { path: thing(m[1]) })],
  [/^tag (it|this|this file|that file|.+\.\w{2,4}) (red|orange|yellow|green|blue|purple|gr[ea]y)$/, (m) => file("tag", { path: thing(m[1]), colour: m[2] })],
  [/^open my (?:last|latest|newest) download$/, () => file("open", { latest: true })],
  [/^open ([^/]+\.\w{2,5}) in (.+)$/, (m, find) => { const app = find(m[2]); return app ? file("open", { path: thing(m[1]), app }) : null; }],
  [/^copy the path of (it|this|this file|that file|.+\.\w{2,4})$/, (m) => file("copy_path", { path: thing(m[1]) })],
  [/^make a (jpe?g|png|heic|tiff) (?:copy|version) of (it|this(?: \w+)?|.+\.\w{2,4})$/, (m) => file("picture", { path: thing(m[2]), format: m[1] })],
  [/^(?:make|resize) (this picture|this image|this photo|it|.+\.\w{2,4}) (?:to )?(\d{2,5})(?: ?px| pixels)? wide$/, (m) => file("picture", { path: thing(m[1]), width: Number(m[2]) })],
  [/^(?:join|merge|combine) (?:these|those|the|my) (?:two )?pdfs$/, () => file("join_pdfs")],
  [/^copy the text (?:in|from|of) (this (?:image|picture|photo)|it|.+\.\w{2,4})$/, (m) => file("text_of", { path: thing(m[1]) })],
  [/^remove the background (?:from|of) (this (?:photo|picture|image)|it|.+\.\w{2,4})$/, (m) => file("cut_out", { path: thing(m[1]) })],
  [/^sort the (.+?) folder by (?:file )?type$/, (m) => file("sort", { path: bare(m[1]) })],
  // Pages of a browser.
  [/^(?:open|show)(?: me)? my history$/, () => front("history")],
  [/^bookmark (?:this|the) page$/, () => front("bookmark")],
  [/^(?:open|give me) a (?:new )?private window$/, () => front("private_window")],
  [/^(?:go|switch) to the (.+?) tab$/, (m) => (/^(?:next|previous|last|first)$/i.test(m[1]) ? null : front("tab", { name: bare(m[1]) }))],
  [/^find (?:the word )?(.+?) (?:on|in) (?:this|that|the) page$|^find the word (.+)$/, (m) => front("find", { text: bare(m[1] ?? m[2]) })],
  [/^type:? (?:out )?["“]?(.+?)["”]?$/, (m) => (/^(?:a |an |in |into |some |the |my )/i.test(m[1]) ? null : front("type", { text: bare(m[1]) }))],
  // Words of a pop-up on the screen.
  [/^press (.+?) in the pop-?up$/, (m) => ({ name: "system_popup", args: { action: "press", button: bare(m[1]) } })],
];

/** @returns {{calls: object[], text?: string} | null} */
export function macPlan(t, find) {
  const s = String(t).replace(/\s+/g, " ").trim();
  const sum = convert(s);
  if (sum) return { calls: [], text: sum };
  const own = systemPlan(s, find);
  if (own) return own.length === 1 && own[0].name === "mac_settings" && own[0].args.page ? { pane: own[0].args.page } : { calls: own };
  for (const [re, to] of ROWS) {
    const m = new RegExp(re.source, "i").exec(s);
    if (!m) continue;
    const got = to(m, find);
    if (!got) continue;

    if (got.pane) return { pane: got.pane };
    return { calls: [got].flat() };
  }
  return null;
}
