// The same ordinary Mac actions, said in words no pattern has (instant-system.js): found by the thing and what is to be done with it, in any order, and
// only when every other word is known to say nothing more. "Shove it over to the right, half screen" is the right half; "write a note about the left
// window in the kitchen" has words that belong to something else, and is left alone.
const FILL = new Set(("a an the my this that these those it its i i'd me we you your can could would will please pls now just then so ok okay hey jarvis for to of on in into onto at from with by up down over across out off away "
  + "is are be do go get got want need like let make makes put give have has some more bit little again back here there right-now mac macbook computer laptop quickly quick straight all whole entire thanks thank kindly maybe also and one ones which i'm im").split(" "));
const NUMBERS = { ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, half: 50, halfway: 50, full: 100, max: 100, maximum: 100 };
const mac = (what, more = {}) => ({ name: "mac", args: { do: what, ...more } }), front = (action) => ({ name: "in_front", args: { action } }), pane = (page) => ({ name: "mac_settings", args: { page } });
const OFF = /\b(?:off|disable|deactivate|stop|no|don't|hide|without|remove|disappear|away)\b/, state = (t) => (OFF.test(t) ? "off" : "on"), WIN = "window|windows|it|this|that|app";
const place = (p) => mac("arrange", { place: p }), pref = (name, s) => mac("pref", { name, state: s }), cc = (what, s) => mac("control", { what, state: s });
const MOVE = "move|takes|fills|yeah|shift|shove|snap|pop|stick|slide|push|throw|send|bring|place|take|side|half|screen|display|part|hand";
const SWITCH = "turn|switch|on|off|enable|disable|activate|deactivate|start|stop|use|mode|flip|set|no|don't";
const number = (t) => { const m = /\b(\d{1,3})\b/.exec(t); if (m) return Math.min(100, Number(m[1])); const w = Object.keys(NUMBERS).find((k) => new RegExp(`\\b${k}\\b`).test(t)); return w ? NUMBERS[w] : null; };

/** all: each must be there; also: words that may be there too; not: with one of these it is something else; to: the call. */
const DEEDS = [
  { all: ["corner", "top|upper|bottom|lower", "left|right"], also: `${WIN}|${MOVE}|quarter`, to: (t) => place((/top|upper/.test(t) ? "top" : "bottom") + (/left/.test(t) ? "left" : "right")) },
  { all: ["half|side|move|shove|snap|slide|push|shift", "left|right", "window|it|this|half"], also: `${WIN}|${MOVE}`, not: /\b(?:desktop|space|dock|top|bottom|tab)\b/, to: (t) => place(/left/.test(t) ? "left" : "right") },
  { all: ["top|upper|bottom|lower", "half|snap|window|shove|slide"], also: `${WIN}|${MOVE}`, not: /\b(?:dock|left|right|bar|scroll|tab)\b/, to: (t) => place(/top|upper/.test(t) ? "top" : "bottom") },
  { all: ["other|second|external|next", "screen|display|monitor", "window|it|this"], also: `${WIN}|${MOVE}`, to: () => place("other") },
  { all: ["centre|center|middle|central", "window|it"], also: `${WIN}|${MOVE}`, to: () => place("centre") },
  { all: ["leave|exit|quit|normal|escape|stop|end|close|out|off", "full", "screen|fullscreen"], also: `mode|turn|switch|${WIN}`, to: () => front("leave_full_screen") },
  { all: ["full", "screen|fullscreen"], also: `${WIN}|mode|enter|safari`, not: /\b(?:capture|screenshot|picture|brightness|safari)\b/, to: () => front("full_screen") },
  { all: ["fill|fills|stretch|big|bigger|maximise|maximize|biggest", "window|it", "screen|display|possible|maximise|maximize"], also: `${WIN}|zoom|as|can|size`, not: /\b(?:text|everything|dock)\b/, to: () => place("fill") },
  { all: ["restore|unminimise|unminimize|back|reopen", "window", "minimised|minimized|dock|unminimise|unminimize|restore"], also: `bring|open|last|${WIN}`, to: () => mac("restore") },
  { all: ["minimise|minimize|tuck|dock|drop|shrink", "window|it"], also: `${WIN}|send|away`, not: /\b(?:hide|hiding|show|size|left|right|bottom|all|every|other|others|back|icons|magnify|magnification)\b/, to: () => front("minimise") },
  { all: ["other|others|else|except", "hide|disappear|vanish", "others|else|apps|windows|programs|everything"], also: `using|leave|except|apps|app|everything|programs|${WIN}`, to: () => mac("hide_all", { front: true }) },
  { all: ["hide|disappear|vanish|away", "app|program"], also: "current|front|moment|using", not: /\b(?:all|other|others|every)\b/, to: () => front("hide") },
  { all: ["next|right|previous|last|left", "desktop|space"], also: "swipe|switch|move|change|another|slide|before", to: (t) => mac("desktop", { to: /\b(?:next|right)\b/.test(t) ? "next" : "previous" }) },
  { all: ["new|fresh|another|extra", "desktop|space"], also: "open|create|add|start", to: () => mac("desktop", { to: "new" }) },
  { all: ["mission|overview", "control|windows|apps"], also: "show|bring|open|see|view|start", to: () => mac("views") },
  { all: ["next|other|another", "window"], also: "switch|cycle|app|change|jump|show|swap", not: /\b(?:close|hide|new|open|screen|display|monitor)\b/, to: () => mac("next_window") },
  { all: ["new|fresh|another|extra", "window"], also: "open|start|create", not: /\bprivate\b/, to: () => front("new_window") },
  { all: ["dock", "zoom|magnify|magnification|grow|magnifying", "icons|zoom|magnify|magnification|magnifying"], also: `icons|icon|effect|${SWITCH}|hover`, to: (t) => pref("dock magnification", state(t)) },
  { all: ["dock", "left|right|bottom", "move|shift|put|change|place|stick|set|sits"], also: "move|shift|stick|set|change|sits|sit|side|screen|have|edge|place", to: (t) => mac("pref", { name: "dock side", to: /\b(left|right|bottom)\b/.exec(t)[1] }) },
  { all: ["dock|dock's", "smaller|shrink|bigger|larger|enlarge"], also: "size|much|too|big|small|tiny|dock's", to: (t) => mac("dock_size", { to: /smaller|shrink/.test(t) ? "smaller" : "bigger" }) },
  { all: ["dock", "show|visible|bring|see|hide|hiding|disappear|auto|autohide|away"], also: `${SWITCH}|always|keep|automatically|stay|don't|screen|bottom`, to: (t) => mac("dock", { state: /\b(?:show|visible|bring|see|stay|keep)\b/.test(t) !== /\b(?:don't|stop)\b/.test(t) ? "off" : /\b(?:hiding|hide|autohide)\b/.test(t) && /\b(?:off|stop|disable)\b/.test(t) ? "off" : "on" }) },
  { all: ["light", "mode|mac"], also: `${SWITCH}|appearance|theme|look`, not: /\b(?:keyboard|night|brighter)\b/, to: (t) => cc("dark mode", OFF.test(t) ? "on" : "off") },
  { all: ["dark|black", "mode|mac"], also: `${SWITCH}|appearance|theme|look`, to: (t) => cc("dark mode", state(t)) },
  { all: ["wallpaper|background|picture", "change|swap|new|different|another|wallpaper"], also: "desktop|set|choose|pick|screen", not: /\b(?:delete|save|send|take|find|music)\b/, to: () => pane("wallpaper") },
  { all: ["warmer|night", "screen|shift|colours|colors"], also: `${SWITCH}|night`, to: (t) => cc("night shift", state(t)) },
  { all: ["keyboard|keys", "light|lights|backlight|backlighting"], also: `${SWITCH}|brightness|percent`, to: (t) => mac("control", { what: "keyboard light", to: String(number(t) ?? (state(t) === "off" ? 0 : 60)) }) },
  { all: ["brightness", String.raw`\d{1,3}|${Object.keys(NUMBERS).join("|")}`], also: "screen|percent|set|display|turn", to: (t) => mac("brightness", { to: String(number(t)) }) },
  { all: ["brighter|darker|dimmer|dim|brighten"], also: "screen|display|much", not: /\b(?:keyboard|keys|mode)\b/, to: (t) => mac("brightness", { to: /bright/.test(t) ? "up" : "down" }) },
  { all: ["volume|sound", String.raw`\d{1,3}|${Object.keys(NUMBERS).join("|")}`], also: "set|percent|turn", not: /\b(?:microphone|mic|alert)\b/, to: (t) => ({ name: "mac_settings", args: { volume: String(number(t)) } }) },
  { all: ["microphone|mic", "mute|off|unmute"], also: "turn|switch", to: (t) => mac("level", { kind: "input", to: /unmute/.test(t) ? "unmute" : "mute" }) },
  { all: ["microphone|mic|input", "change|different|another|other|switch"], also: "use|device|pick|choose", to: () => mac("sound_device", { input: true }) },
  { all: ["sound|audio|music", "headphones|airpods|speakers|speaker|earphones"], also: "send|play|through|switch|change|move|output|use|macbook", to: (t) => mac("sound_device", { to: /headphones|airpods|earphones/.test(t) ? "headphones" : "speakers" }) },
  { all: ["output|speaker|speakers", "change|different|another|other|switch"], also: "use|device|pick|choose|sound|audio", to: () => mac("sound_device", {}) },
  { all: ["screen|display|displays|monitor|resolution", "settings|setting|preferences"], also: "open|show|take|see", not: /\b(?:lock|saver|recording|time)\b/, to: () => pane("displays") },
  { all: ["audio|sound", "settings|setting|preferences"], also: "open|show|take|see", to: () => pane("sound") },
  { all: ["everything|text|writing|things", "bigger|larger|smaller|shrink|scale|enlarge", "screen|display"], also: "size|much|can|read", not: /\bdown\b.*\bpage\b/, to: (t) => mac("display_scale", { to: /small|shrink|scale down/.test(t) ? "smaller" : "bigger" }) },
  { all: ["picture|screenshot|capture|snap|grab|shot|snapshot", "area|part|section|selection|piece|bit"], also: "take|screen|pick|select|choose|display|just", to: () => mac("key", { what: "select" }) },
  { all: ["picture|screenshot|capture|snap|grab|shot|snapshot", "window"], also: "take|only|just|front|open", to: () => mac("screenshot", { part: "window" }) },
  { all: ["screenshot|capture|snap|grab|shot|snapshot|picture", "screen|display|screenshot|desktop"], also: "take", to: () => mac("screenshot") },
  { all: ["stop|end|finish|done", "recording|filming"], also: "screen|video|film|now", to: () => mac("record", { stop: true }) },
  { all: ["record|film|recording|capture", "window"], also: "start|begin|only|just|video|app's|safari", not: /\bsafari\b/, to: () => mac("record", { part: "window" }) },
  { all: ["record|film|recording", "screen|display|desktop"], also: "start|begin|what's|video|happening|everything|make|take", to: () => mac("record") },
  { all: ["screen|display|monitor", "off|sleep"], also: "turn|switch", not: /\b(?:after|never|recording|sharing|mirroring|mode)\b/, to: () => mac("sleep", { what: "display" }) },
  { all: ["awake|sleep|sleeping", "keep|stop|don't|stay|prevent"], also: "going|fall|falling|asleep|screen", not: /\b(?:stop keeping|allow)\b/, to: () => mac("keep_awake", { minutes: 60 }) },
  { all: ["low", "power"], also: `${SWITCH}`, to: (t) => mac("menu_icon", { app: "Battery", choose: "Low Power", want: state(t) }) },
  { all: ["battery|charged|charge", "left|much|full|charged|level|percentage"], also: "how|tell|what|what's|check|still|remaining", not: /\b(?:menu|show|hide|phone|car|bar)\b/, asks: true, to: () => mac("battery") },
  { all: ["storage|space|disk|drive", "free|left|full|check|much"], also: "how|tell|hard|disk|storage|space|remaining|still", not: /\b(?:desktop|next|new)\b/, asks: true, to: () => mac("storage") },
  { all: ["tap|tapping", "click"], also: `${SWITCH}|trackpad|by`, to: (t) => pref("tap to click", state(t)) },
  { all: ["natural|direction", "scrolling|scroll"], also: `${SWITCH}|change|reverse|flip`, to: (t) => (/direction|reverse|flip/.test(t) ? pref("natural scrolling", "toggle") : pref("natural scrolling", state(t))) },
  { all: ["scroll", "bars|bar|scrollbars"], also: "always|show|showing|visible|see|time|times|hide|keep|only|when|while|scrolling", to: (t) => mac("pref", { name: "scroll bars", to: /\b(?:hide|only|when|while)\b/.test(t) ? "WhenScrolling" : "Always" }) },
  { all: ["autocorrect|autocorrection|correcting|spelling", "off|on|stop|enable|disable|autocorrect|correcting"], also: `${SWITCH}|spelling|words`, to: (t) => pref("autocorrect", state(t)) },
  { all: ["hidden|invisible", "files"], also: `show|see|hide|visible|${SWITCH}|finder|reveal`, to: (t) => mac("hidden_files", { state: state(t) }) },
  { all: ["file", "endings|extensions|extension|ending"], also: `show|see|hide|${SWITCH}|finder|always|names`, to: (t) => pref("file extensions", state(t)) },
  { all: ["battery", "percent|percentage", "menu|bar"], also: "show|see|hide|top|display", to: (t) => pref("battery percentage", state(t)) },
  { all: ["menu|top", "bar", "hide|away|show|disappear|auto|visible|autohide"], also: "always|time|times|keep|automatically|see|stay", not: /\b(?:battery|icon|icons|dock|tab|window)\b/, to: (t) => pref("menu bar hiding", /\b(?:show|visible|see|stay|keep)\b/.test(t) ? "off" : "on") },
  { all: ["control|quick", "centre|center|panel|settings"], also: "open|show|see|top", to: () => mac("key", { what: "control centre" }) },
  { all: ["notification|notifications|alerts", "centre|center|panel|list|show|open"], also: "open|show|see|side", not: /\b(?:settings|off|turn|stop)\b/, to: () => mac("key", { what: "notifications" }) },
  { all: ["corner|corners", "hot|screen|hover"], also: `change|what|something|when|${SWITCH}|open|settings`, not: /\b(?:window|top|bottom|left|right)\b/, to: () => pane("desktop and dock") },
  { all: ["accent|highlight|highlights|buttons", "colour|color"], also: "change|pick|choose|different|highlights|and|set", to: () => pane("appearance") },
  { all: ["true", "tone"], also: SWITCH, to: (t) => cc("true tone", state(t)) },
  { all: ["trash|bin", "open|show|what's|see"], also: "look|inside|folder|mac's", not: /\b(?:empty|delete)\b/, to: () => mac("key", { what: "trash" }) },
];
const ASKING = /^(?:what|why|how|when|where|who|which|is|are|does|did|do)\b/, ABOUT = /\b(?:about|called|named|search|google|look up|find|write|remind|note|email|message|tell .* that|explain)\b/;
const has = (part, words) => { const r = new RegExp(`^(?:${part})$`); return words.some((w) => r.test(w)); };

/** The call for `text`, or null. At most 14 words: a longer sentence says more than one plain thing. */
export function loosePlan(text) {
  const t = String(text ?? "").toLowerCase().replace(/[’]/g, "'").replace(/%/g, " percent").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim(), words = t.split(" ");
  if (words.length < 2 || words.length > 14 || ABOUT.test(t)) return null;
  for (const d of DEEDS) {
    if ((ASKING.test(t) && !d.asks) || d.not?.test(t) || !d.all.every((p) => has(p, words))) continue;
    const known = new RegExp(`^(?:${[...d.all, d.also].join("|")})$`);
    if (words.every((w) => FILL.has(w) || known.test(w))) return d.to(t);
  }
  return null;
}
