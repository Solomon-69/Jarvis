// The ordinary windows and settings of a Mac in the words people use for them, without a model: "left half please", "make the dock smaller", "use the
// MacBook speakers", "record my screen" (30 Dec 2026: 153 of 405 such sentences were done at once before). tools/instant/count.mjs counts them.
// Whole sentences only, as in instant-mac.js: what no row takes whole goes on to the others.
const mac = (what, more = {}) => ({ name: "mac", args: { do: what, ...more } }), front = (action) => ({ name: "in_front", args: { action } }), pane = (page) => ({ name: "mac_settings", args: { page } });
const cc = (what, state) => mac("control", { what, state }), sound = (volume) => ({ name: "mac_settings", args: { volume } });
const W = String.raw`(?:it|this|that|(?:this |the |my |that )?window)`, SCREEN = String.raw`(?: of (?:the|my) (?:screen|display))?`, HALF = String.raw`(?:left|right|top|bottom|upper|lower)`;
const re = (s) => new RegExp(`^(?:${s})$`, "i");
const sideOf = (s) => ({ upper: "top", lower: "bottom" })[s.toLowerCase()] ?? s.toLowerCase();
const PERCENT = String.raw`(\d{1,3})(?: ?%| percent)?`, amount = (s) => (/^(?:half|halfway)$/i.test(s) ? "50" : /^(?:full|max|maximum|the maximum)$/i.test(s) ? "100" : String(Math.min(100, Number(s))));
const ON = /^(?:on|enable|activate|start|use)$/i;
/** Every way to say that `name` is switched on or off, each with the word that says which: "turn X on", "disable X", "X off". */
const switched = (name, call) => [
  [re(`(?:turn|switch|put) (on|off) (?:the |my )?(?:${name})`), (m) => call(ON.test(m[1]) ? "on" : "off")], [re(`(?:(?:turn|switch|put) )?(?:the |my )?(?:${name}) (on|off)`), (m) => call(ON.test(m[1]) ? "on" : "off")],
  [re(`(enable|activate|disable|deactivate|stop) (?:the |my )?(?:${name})`), (m) => call(ON.test(m[1]) ? "on" : "off")],
];

const ROWS = [
  // Where a window stands.
  [re(`(?:(?:put|move|snap|place|send|bring|make|let) )?${W} (?:to |on |in |into |onto |at |fill |take )?(?:up )?(?:the )?(${HALF})(?: half| side)?${SCREEN}`), (m) => (/^(?:it|this|that) \w+$/i.test(m[0]) ? null : mac("arrange", { place: sideOf(m[1]) }))],
  [re(`(?:the )?(${HALF}) half${SCREEN}`), (m) => mac("arrange", { place: sideOf(m[1]) })],
  [re(`(?:(?:put|move|snap|place|send) )?(?:${W} )?(?:to |on |in |into )?(?:the )?(top|bottom|upper|lower)[ -](left|right)(?:[ -]?(?:hand )?(?:corner|quarter|side))?${SCREEN}`), (m) => mac("arrange", { place: sideOf(m[1]) + m[2].toLowerCase() })],
  [re(`(?:maximi[sz]e|zoom|fill the screen with) ${W}|fill the screen|make ${W} (?:as (?:big|large) as (?:possible|it gets)|fill the (?:whole )?screen)|(?:make|let) ${W} take (?:up )?the whole screen`), () => mac("arrange", { place: "fill" })],
  [re(`(?:(?:put|move|place|bring) )?${W} (?:to|in|into|on) the (?:centre|center|middle)${SCREEN}|(?:the )?(?:middle|centre|center) of the screen`), () => mac("arrange", { place: "centre" })],
  [re(`(?:(?:put|move|send|bring|throw) )?${W} (?:to|on|onto) (?:the |my )?(?:other|second|external|next) (?:screen|display|monitor)`), () => mac("arrange", { place: "other" })],
  [re(`(?:enter|start|use) full[ -]?screen`), () => front("full_screen")],
  [re(`(?:put|send|drop) ${W} (?:down )?(?:in|into|to) the dock`), () => front("minimise")], [re(`(?:put|send) (?:all|every) (?:the |my )?windows? (?:in|into|to) the dock`), () => mac("hide_all")],
  [re(`(?:bring|get|put) (?:back (?:the |my )?(?:minimi[sz]ed |last )?window|(?:the |my )?(?:minimi[sz]ed |last )?window back)|(?:unminimi[sz]e|restore) (?:it|(?:the |this |my )?(?:minimi[sz]ed |last )?window)|open the (?:minimi[sz]ed )?window (?:from|in) the dock(?: again)?`), () => mac("restore")],
  [re(`hide (?:it|this)`), () => front("hide")], [re(`hide the others|(?:only show|show only) this (?:app|window|one)`), () => mac("hide_all", { front: true })],
  [re(`put (.+) out of (?:sight|the way)`), (m, find) => { const app = find(m[1]); return app ? mac("hide", { app }) : null; }],
  [re(`(?:switch|go|change|move|swap) to (?:the |another |an)?(?:other|next)? ?window(?: of this app)?|(?:the )?other window|(?:change|switch|swap) windows?`), () => mac("next_window")],
  [re(`(?:(?:open|make|give me|create|i want) )?(?:a |another )?(?:new )?window`), (m) => (/new|another/i.test(m[0]) ? front("new_window") : null)],
  // Two apps and nothing else.
  [re(`(?:put )?(.+?) (?:on|to) the (left|right)(?: (?:half|side))?(?: and|,| and then) (.+?) (?:on|to) the (left|right)(?: (?:half|side))?`), (m, find) => two(find, m[1], m[3], m[2])],
  [re(`(?:split the screen (?:with|between)|(?:only )?show only|show just) (.+?) (?:and|with) (.+?)|i (?:want|need) (.+?) (?:and|with|next to|beside) (.+?)(?: side by side| (?:next to|beside) each other)`), (m, find) => two(find, m[1] ?? m[3], m[2] ?? m[4])],
  [re(`(?:only keep|keep only|just keep) (.+?)(?: open)?`), (m, find) => { const keep = m[1].split(/,\s*(?:and )?| and /i).map((a) => find(a)); return keep.every(Boolean) ? mac("close_all", { keep }) : null; }],
  // Desktops and views.
  [re(`(?:the |my )?desktop`), () => mac("views", { view: "desktop" })],
  [re(`(?:bring|get|put) (?:back )?(?:all )?(?:the |my )windows(?: back)?|show (?:me )?(?:the |my )windows again|hide the desktop`), (m) => (/back|again|hide/i.test(m[0]) ? mac("views", { view: "windows_back" }) : null)],
  [re(`(?:close|hide|leave) (?:the )?(control cent(?:re|er)|spotlight|notification cent(?:re|er)|notifications)`), (m) => mac("key", { what: /^control/i.test(m[1]) ? "control centre" : /^spot/i.test(m[1]) ? "spotlight" : "notifications", off: true })],
  [re(`(?:(?:go|switch|move|change) (?:to )?)?(?:the |one )?(?:desktop|space) (?:on|to) the (left|right)|(?:go|move|switch) (?:one )?(?:desktop|space) (?:to the )?(left|right)`), (m) => mac("desktop", { to: /right/i.test(m[1] ?? m[2]) ? "next" : "previous" })],
  [re(`(?:go|move|switch) (back|forward)(?: (?:one|a))? (?:desktop|space)|(?:go|move|switch) one (?:desktop|space) (back|forward)`), (m) => mac("desktop", { to: /back/i.test(m[1] ?? m[2]) ? "previous" : "next" })], [re("(?:a )?new (?:desktop|space)"), () => mac("desktop", { to: "new" })],
  [re(`show (?:me )?(?:everything (?:that(?:'s| is) )?open|all (?:my |the )?open windows|all my windows)`), () => mac("views")],
  [re(`(?:open |show (?:me )?)?(?:the )?(?:launchpad|apps view|app library)`), () => mac("views", { view: "apps" })],
  [re(`(?:open|show)(?: me)? (?:the )?spotlight(?: search)?|spotlight`), () => mac("key", { what: "spotlight" })],
  [re(`(?:open|show)(?: me)? (?:the )?control cent(?:re|er)`), () => mac("key", { what: "control centre" })], [re(`(?:open|show)(?: me)? (?:the |my )?(?:notification cent(?:re|er)|notifications|widgets)`), () => mac("key", { what: "notifications" })],
  [re(`(?:open|show)(?: me)? (?:the |my )?(?:trash|bin|rubbish)(?: can| bin)?|what(?:'s| is) in (?:the |my )?(?:trash|bin)`), () => mac("key", { what: "trash" })],
  // The Dock, the menu bar, Finder.
  [re(`(?:turn|switch) (on|off) (?:the )?dock hiding|(?:turn|switch) (?:the )?dock hiding (on|off)`), (m) => mac("dock", { state: (m[1] ?? m[2]).toLowerCase() })],
  [re(`(?:make the dock (?:disappear|go away)|(?:automatically |auto-?)hide the dock|hide the dock automatically|i don(?:'|o)?n?(?:'t|t| not) want to see the dock)`), () => mac("dock", { state: "on" })],
  [re(`(?:bring (?:back the dock|the dock back)|always show the dock|(?:keep|make) the dock (?:visible|stay|on the screen)|stop hiding the dock)`), () => mac("dock", { state: "off" })],
  [re(`(?:(?:put|move|i want|place) )?(?:the |my )?dock (?:on|to|at|in) the (left|right|bottom)(?: side)?${SCREEN}`), (m) => mac("pref", { name: "dock side", to: m[1].toLowerCase() })],
  [re(`make (?:the |my )?dock (?:a bit |a little |much )?(smaller|bigger|larger)|(?:a )?(smaller|bigger|larger) dock|(increase|decrease|reduce) the size of the dock`), (m) => mac("dock_size", { to: /small|decr|redu/i.test(m[1] ?? m[2] ?? m[3]) ? "smaller" : "bigger" })],
  ...switched("dock magnification|magnification in the dock|magnification of the dock", (state) => mac("pref", { name: "dock magnification", state })), [re("magnify the (?:dock(?: icons)?|icons in the dock)"), () => mac("pref", { name: "dock magnification", state: "on" })], [re("(?:stop the dock (?:from )?magnifying|don't magnify the dock)"), () => mac("pref", { name: "dock magnification", state: "off" })],
  [re(`(?:always )?hide the menu ?bar|(?:automatically |auto-?)hide the menu ?bar`), () => mac("pref", { name: "menu bar hiding", state: "on" })], [re(`(?:always )?show the menu ?bar|(?:keep the menu ?bar visible|stop hiding the menu ?bar)`), () => mac("pref", { name: "menu bar hiding", state: "off" })],
  [re(`(show|hide) (?:the )?battery percentage(?: in the menu ?bar)?`), (m) => mac("pref", { name: "battery percentage", state: /show/i.test(m[1]) ? "on" : "off" })],
  [re(`(?:(?:always|please) )?(show|hide|don't show)(?: me)?(?: the| all)? (?:the )?file(?:name)? extensions`), (m) => mac("pref", { name: "file extensions", state: /^show/i.test(m[1]) ? "on" : "off" })], ...switched("file(?:name)? extensions", (state) => mac("pref", { name: "file extensions", state })),
  [re(`(show|hide|don't show|stop showing)(?: me)? (?:the )?hidden files(?: in finder)?`), (m) => mac("hidden_files", { state: /^show/i.test(m[1]) ? "on" : "off" })], ...switched("hidden files", (state) => mac("hidden_files", { state })),
  [re(`(?:always show|show) (?:the )?scroll ?bars(?: always)?|scroll ?bars always(?: on| visible)?`), () => mac("pref", { name: "scroll bars", to: "Always" })], [re(`(?:hide (?:the )?scroll ?bars|(?:only )?show (?:the )?scroll ?bars only (?:when|while) scrolling)`), () => mac("pref", { name: "scroll bars", to: "WhenScrolling" })],
  // How it looks.
  [re("go dark"), () => cc("dark mode", "on")], [re("(?:go )?(?:back )?to light mode|go light"), () => cc("dark mode", "off")],
  [re(`(?:set (?:the |my )?appearance to automatic|(?:automatic|auto) (?:dark mode|appearance)|(?:switch|change) dark mode automatically|(?:let|make) (?:the|my) mac (?:change|switch) between light and dark(?: by itself| automatically)?)`), () => pane("appearance")],
  [re(`(?:change|set|pick|choose) (?:my |the |a new |a )?(?:wallpaper|desktop (?:background|picture))|(?:the )?next wallpaper|(?:give me |i want )?(?:another|a new|a different) wallpaper`), () => pane("wallpaper")],
  [re(`(?:change |make |set )?(?:the |my )?(?:accent|highlight) colou?r (?:to )?(\\w+)|use the (\\w+) accent(?: colou?r)?`), (m) => mac("accent", { to: (m[1] ?? m[2]).toLowerCase() })],
  [re(`make the screen warmer`), () => cc("night shift", "on")], ...switched("night shift", (s) => cc("night shift", s)), ...switched("true tone", (s) => cc("true tone", s)), ...switched("stage manager", (s) => mac("stage_manager", { state: s })),
  [re(`(?:turn (?:on|off) )?(?:reduce|less) (?:motion|transparency)|(?:turn|switch) off transparency|increase (?:the )?contrast|(?:make|open) the (?:pointer|cursor|mouse pointer) (?:bigger|smaller|settings)|(?:turn (?:on|off) )?screen zoom`), () => pane("accessibility")],
  // Light.
  [re(`(?:set |put )?(?:the |my )?(?:screen )?brightness (?:to |at |up to |down to )?(?:${PERCENT}|(half|full|max|maximum))|(full|half) brightness`), (m) => mac("brightness", { to: amount(m[1] ?? m[2] ?? m[3]) })],
  [re(`(?:set |put |turn )?(?:the |my )?keyboard (?:back)?light(?:ing)? (?:to |at )?(?:${PERCENT}|(half|full|max|on|off))`), (m) => light(m[1] ?? m[2])], [re(`turn (on|off) (?:the |my )?keyboard (?:back)?light(?:ing)?`), (m) => light(m[1])],
  [re(`turn (up|down) (?:the |my )?keyboard (?:back)?light(?:ing)?|make the keyboard (brighter|darker|dimmer)|keyboard (?:back)?light (up|down)`), (m) => light(/up|bright/i.test(m[1] ?? m[2] ?? m[3]) ? "80" : "20")],
  // Sound.
  [re(`(?:set |put |turn )?(?:the |my )?(?:volume|sound) (?:to |at )?(half|full|max|maximum)|(full|half) volume`), (m) => sound(amount(m[1] ?? m[2]))],
  [re(`(mute|unmute|turn off|turn on|switch off|switch on) (?:my |the )?(?:mic|microphone)`), (m) => mac("level", { kind: "input", to: /^(?:mute|turn off|switch off)$/i.test(m[1]) ? "mute" : "unmute" })],
  [re(`(?:(?:set |put )?(?:my |the )?(?:mic|microphone) (?:volume |level )?(?:to )?(?:${PERCENT}|(up|down)))|turn (up|down) (?:my |the )?(?:mic|microphone)`), (m) => mac("level", { kind: "input", to: m[1] ?? (m[2] ?? m[3]).toLowerCase() })],
  [re(`(?:set |put )?(?:the )?alert (?:volume|sounds?) (?:to |at )?${PERCENT}`), (m) => mac("level", { kind: "alert", to: m[1] })], [re(`(?:turn|switch) (?:off )?(?:the )?alert sounds?(?: off)?|no (?:more )?alert sounds?|mute (?:the )?alerts?`), (m) => (/off|no|mute/i.test(m[0]) ? mac("level", { kind: "alert", to: "mute" }) : null)],
  [re(`(?:turn (?:on|off) (?:the )?sound effects|change the alert sound)`), () => pane("sound")],
  [re(`(?:change|show(?: me)?|switch) (?:the |my )?(?:(?:sound |audio )?(output|input)(?: device)?|microphones)`), (m) => mac("sound_device", { input: !/output/i.test(m[1] ?? "") })],
  [re(`(?:switch|change|set) (?:the |my )?(?:microphone|mic|(?:sound |audio )?input) to (?:the |my )?(.+?)(?: one| microphone| mic)?|use (?:the |my )(.+?) (?:microphone|mic)`), (m) => mac("sound_device", { input: true, to: device(m[1] ?? m[2]) })],
  [re(`(?:switch|change|set|move) (?:the |my )?(?:sound|audio|music)(?: output)? to (?:the |my )?(.+?)|(?:play|put) (?:the |my )?(?:sound|audio|music) (?:through|on|over) (?:the |my )?(.+?)|use (?:the |my )?((?:.+ )?(?:speakers?|headphones|airpods|earphones))`), (m) => { const to = device(m[1] ?? m[2] ?? m[3]); return DEVICE.test(to) ? mac("sound_device", { to }) : null; }],
  [re(`airdrop (?:for |to )?(everyone|contacts only|contacts)`), (m) => mac("control", { what: "airdrop", state: "on", choose: /every/i.test(m[1]) ? "Everyone" : "Contacts Only" })], [re("(?:open|show(?: me)?) airdrop"), () => mac("control", { what: "airdrop", show: true })],
  // The size of everything.
  [re(`(?:make )?(?:everything|the text|all the text) on (?:the|my) screen (?:a bit |a little )?(bigger|larger|smaller)`), (m) => mac("display_scale", { to: /small/i.test(m[1]) ? "smaller" : "bigger" })], [re(`(?:give me )?more space on (?:the|my) (?:display|screen)|(?:change|set) the resolution to more space`), () => mac("display_scale", { to: "smaller" })],
  [re(`(?:open )?(?:the )?(?:displays|(?:screen |display )?resolution(?: settings)?)`), () => pane("displays")],
  // Pictures and films of the screen.
  [re(`(?:take )?(?:a )?(?:screenshot|picture) of (?:the |my )?(?:whole|entire|full) screen`), () => mac("screenshot")], [re(`(?:capture|(?:take a )?picture of) (?:this|the) window|window screenshot|screenshot (?:of )?this window`), () => mac("screenshot", { part: "window" })],
  [re(`(?:take a |make a )?(?:screenshot|capture|picture)? ?(?:of )?(?:a )?(?:part|selection|area)(?: of (?:the|my) screen)?|(?:let me )?select an? (?:area|part) (?:to screenshot|for a screenshot)`), (m) => (/screenshot|capture|picture/i.test(m[0]) ? mac("key", { what: "select" }) : null)],
  [re(`(?:start |begin |make )?(?:a |the )?screen[ -]?recording|(?:(?:start|begin) )?record(?:ing)? (?:the|my) (?:whole |entire )?screen|film (?:the|my) screen`), () => mac("record")],
  [re(`(?:(?:start|begin) )?(?:record(?:ing)?|film) (?:this|the) window|(?:make|start) a (?:recording|film) of (?:this|the) window`), () => mac("record", { part: "window" })],
  [re(`(?:(?:start|begin) )?(?:record(?:ing)?|film) (?:the )?(.+?) window`), (m, find) => { const app = find(m[1]); return app ? [{ name: "open_app", args: { app } }, mac("record", { part: "window" })] : null; }],
  [re(`(?:stop|end|finish) (?:the |my |this )?(?:screen[ -]?)?(?:recording|filming)(?: (?:the|my) screen)?`), () => mac("record", { stop: true })],
  // Sleep, power, disk.
  [re(`(?:turn|switch) (?:the |my )?(?:screen|display) off|(?:turn|switch) off (?:the |my )?screen|put the (?:screen|display) to sleep|(?:screen|display) off`), () => mac("sleep", { what: "display" })],
  [re(`(?:turn the (?:display|screen) off after .+|never turn off the (?:display|screen)|(?:set|start) the screen ?saver (?:to start )?after .+|require (?:the |a )?password .+)`), () => pane("lock screen")],
  [re(`keep the (?:screen|display|mac) (?:on|awake)(?: for (?:an|one) hour)?|don't let (?:the|my) (?:mac|screen) (?:go to )?sleep|(?:stay|keep) awake`), () => mac("keep_awake", { minutes: 60 })],
  [re(`(?:low power mode|power saving(?: mode)?) (on|off)|(enable|disable) (?:low power mode|power saving(?: mode)?)|save (?:the )?battery`), (m) => mac("menu_icon", { app: "Battery", choose: "Low Power", want: /off|disable/i.test(m[1] ?? m[2] ?? "") ? "off" : "on" })],
  [re(`how full is (?:the|my) battery`), () => mac("battery")], [re(`how much (?:storage|disk space|space) (?:is|do i have) ?(?:left|free|there)?(?: on (?:the|my) (?:mac|disk))?|free (?:disk )?space|is my (?:disk|mac|drive) full|(?:storage|space) left`), () => mac("storage")],
  // Trackpad and keyboard.
  ...switched("tap to click", (state) => mac("pref", { name: "tap to click", state })), ...switched("natural scrolling", (state) => mac("pref", { name: "natural scrolling", state })), ...switched("auto-?correct(?:ion)?", (state) => mac("pref", { name: "autocorrect", state })),
  [re(`(?:make the (?:mouse|pointer|cursor|trackpad) (?:faster|slower)|(?:increase|decrease) the (?:tracking|pointer|mouse|trackpad) speed|(?:faster|slower) (?:trackpad|mouse|pointer))`), (m) => pane(/mouse/i.test(m[0]) ? "mouse" : "trackpad")],
  [re(`(?:make the key repeat (?:faster|slower)|(?:switch|change|set) the keyboard to \\w+)`), () => pane("keyboard")],
  [re(`(?:(?:open|set up|change|show(?: me)?) )?(?:the )?hot corners?(?: settings)?|open (?:the )?hot corner settings`), () => pane("desktop and dock")], [re(`open (?:the )?notification settings`), () => pane("notifications")],
];
const DEVICE = /speaker|headphone|airpod|earphone|headset|macbook|built|display|monitor|homepod|beats|bose|sony/i;
const device = (s) => { const t = s.toLowerCase().replace(/['’]s\b/g, "").trim(); return /^(?:macbook|built|internal)/.test(t) ? "macbook" : /headphone|earphone|headset/.test(t) ? "headphones" : /^speakers?$/.test(t) ? "speakers" : t; };
const light = (to) => mac("control", { what: "keyboard light", to: to === "on" ? "60" : to === "off" ? "0" : amount(to) });
/** Two apps side by side and nothing else in view. */
function two(find, a, b, side = "left") {
  const first = find(a), second = find(b);
  if (!first || !second || first === second) return null;
  const [left, right] = side.toLowerCase() === "right" ? [second, first] : [first, second];
  return [...[left, right].map((app) => ({ name: "open_app", args: { app } })), mac("arrange", { left, right })];
}

export function systemPlan(t, find) {
  const s = String(t).trim().replace(/[.!?]+$/, "").replace(/’/g, "'").replace(/^(?:(?:please|can you|could you|now|ok|jarvis|hey jarvis|just)[, ]+)+/i, "").replace(/[, ]+(?:please|now|for me|thanks|again)$/i, "").trim();
  for (const [r, to] of ROWS) { const m = r.exec(s), call = m && to(m, find); if (call) return [call].flat(); }
  return null;
}
