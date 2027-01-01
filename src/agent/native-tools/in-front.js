// The small things people say most, done in the app in front without a look at the screen: scroll, close a tab, go back, full screen,
// play or pause. Each is one key or one press, so it takes a fraction of a second where a planned step takes two or more.
import { exec } from "./sh.js";
import { frontApp } from "../../executor/pen.js";
import { platform } from "../../platform/index.js";
import { controls } from "./press-named.js";
import { helper } from "./mac.js";
import { is, openedOf } from "../opened.js";

const BROWSER = /^(?:com\.apple\.safari|com\.google\.chrome|org\.mozilla\.firefox|company\.thebrowser\.browser|com\.brave\.browser|com\.microsoft\.edgemac)$/i;
/** Where people write, the key for "back" pulls the paragraph to the left instead: no page to go back to there (30 Dec 2026). */
const WRITES = /^com\.(?:apple\.(?:Notes|TextEdit|iWork\.\w+|Pages|Numbers|Keynote|dt\.Xcode|mail|freeform)|microsoft\.(?:Word|Excel|Powerpoint|VSCode\w*|Outlook))$|obsidian|sublimetext|jetbrains/i;
/** action -> [key, what was done, only in a browser]. */
const KEYS = {
  close_tab: ["cmd+w", "Closed the tab."], new_tab: ["cmd+t", "Opened a new tab."], reopen_tab: ["cmd+shift+t", "Brought the tab back.", true],
  next_tab: ["ctrl+Tab", "Next tab."], previous_tab: ["ctrl+shift+Tab", "Previous tab."],
  back: ["cmd+[", "Went back."], forward: ["cmd+]", "Went forward."], reload: ["cmd+r", "Reloaded.", true],
  top: ["cmd+Up", "At the top."], bottom: ["cmd+Down", "At the bottom."], zoom_in: ["cmd+=", "Bigger."], zoom_out: ["cmd+-", "Smaller."], actual_size: ["cmd+0", "Normal size."],
  new_window: ["cmd+n", "Opened a new window."], close_window: ["cmd+shift+w", "Closed the window.", true], minimise: ["cmd+m", "Minimised."], hide: ["cmd+h", "Hidden."],
  bold: ["cmd+b", "Bold."], italic: ["cmd+i", "Italic."], underline: ["cmd+u", "Underlined."], new_document: ["cmd+n", "Opened a new document."],
  undo: ["cmd+z", "Undone."], redo: ["cmd+shift+z", "Done again."], copy: ["cmd+c", "Copied."], select_all: ["cmd+a", "All selected."], save: ["cmd+s", "Saved."],
  app_settings: ["cmd+,", "The settings of the app are open."], history: ["cmd+y", "Your history shows.", true], private_window: ["cmd+shift+n", "A private window is open.", true],
};
export const wantsInFront = (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && /\b(?:scroll|tabs?|full ?screen|pause|zoom|undo|reload|refresh|minimi[sz]e)\b/i.test(m.content));
export const IN_FRONT_HELP = "Do one small thing in the app the user sees, in one call, without observing it first: scroll, tabs, back, reload, full screen, play or pause, zoom, undo.";
export const IN_FRONT_PROPERTIES = {
  action: { type: "string", enum: [...Object.keys(KEYS), "scroll_up", "scroll_down", "scroll_to", "full_screen", "leave_full_screen", "play", "pause"] },
  text: { type: "string", description: "scroll_to: what the part is about, in the words of the page" },
  pages: { type: "number", description: "How far to scroll, in screens (default 0.8)" },
  app: { type: "string", description: "Another app than the one in front" },
};

/** The one button of a page or player whose name says `what`. */
export function playerButton(ax, what) {
  const hits = controls(ax).filter((c) => /button|toggle|check ?box/.test(c.role) && !c.disabled && c.names.some((n) => what.test(n)));
  return hits[0]?.index ?? null;
}
const FULL = /^(?:enter |go )?full ?screen(?: mode)?(?: \(?f\)?| keyboard shortcut f)?$|^(?:plein écran|pantalla completa|vollbild)/i;
const EXIT = /^exit full ?screen/i;
/** Film players that hide their button until the pointer moves: the space bar does it, and the Mac knows whether one plays (it keeps the screen on). */
const PLAYERS = { "com.apple.quicktimeplayerx": "QuickTime Player", "org.videolan.vlc": "VLC", "com.colliderli.iina": "IINA", "com.apple.tv": "TV" };
const plays = async (name, run) => new RegExp(`\\(${name}\\):[^\\n]*DisplaySleep`).test(await run("/usr/bin/pmset", ["-g", "assertions"]).catch(() => ""));
const PLAY = /^(?:play|pause|play\/pause|lecture)(?: video)?(?: \(?k\)?| keyboard shortcut k)?$/i;

/** The window itself, read back: a key said "full screen" of a window that cannot be. */
const whole = async (rt, app, on) => { try { return await helper(rt)("fullscreen", { app, on }); } catch (e) { return { ok: false, why: e.message }; } };

const CLOSED = { gone: "ok: Closed the tab.", asks: "ok: The page asks first whether you want to leave it. What you did there may be lost.", there: "error: the tab is still there" };
const TRIES = 5, LATE_TRIES = 22, LOOK_AGAIN_MS = 90; // a heavy page needs a second or two to go
/** Closes the tab in front and looks whether it is gone: a game took ⌘W for itself, and Jarvis said "Closed the tab" all the same (29 Dec 2026). A page
 *  cannot keep the tab's or window's own close button. Only the very tab that was in front counts, so that never a second one goes. "gone", "there",
 *  or "asks": while Safari's box "Are you sure you want to leave this page?" is open, it answers no look at all; no answer is never taken for gone. */
async function closeTab(rt, x, app) {
  const opened = x.opened ?? openedOf(rt);
  const look = async () => (BROWSER.test(app) && (await opened?.look?.([app]).catch(() => null))) || null;
  const from = await look(), front = from?.windows?.find((w) => w.seen && is(w, app)), row = (from?.tabs ?? []).filter((t) => t.window === front?.id), tab = row.find((t) => t.active);
  await x.key(app, "cmd+w");
  if (!front || (row.length && !tab)) return "gone"; // nothing to compare with
  // A window with one tab lists none: there the window itself has to go.
  const there = (now) => (tab ? now.tabs.some((t) => t.key === tab.key) : now.windows.some((w) => w.id === front.id && w.seen));
  let dumb = false;
  const gone = async (tries) => { for (let i = 0; i < tries; i++) { const now = await look(); dumb = !now; if (dumb) return false; if (!there(now)) return true; await new Promise((k) => setTimeout(k, LOOK_AGAIN_MS)); } return false; };
  if (await gone(TRIES)) return "gone";
  if (dumb && !(await gone(1)) && dumb) return "asks";
  const { said = {} } = (await opened.shut?.(tab ? { tabs: [tab.key] } : { windows: [front.id] }).catch(() => null)) ?? {};
  if (/^(?:asks|unsaved)$/.test(Object.values(said)[0] ?? "")) return "asks";
  return (await gone(LATE_TRIES)) ? "gone" : dumb ? "asks" : "there";
}

/** The part of a page about some words. "Intelligence maze and problem-solving experiments" stands nowhere as it is: then the first words of it count, down to one. */
async function partOf(x, app, asked) {
  const all = asked.split(/\s+/), tries = [asked, ...[3, 2, 1].filter((n) => n < all.length).map((n) => all.slice(0, n).join(" ")).filter((w) => w.length > 4 && !/\s(?:and|or|of|the|a|in|to|for)$/i.test(w))];
  let at;
  for (const words of tries) { at = await x.pagePart(app, words); if (at.no !== "words") return { at, words }; }
  return { at, words: asked };
}

const showApp = async (...a) => (await import("../live/show-app.js")).runShowApp(...a);

export async function runInFront(args = {}, { rt, os = platform.name, front = frontApp, run = exec, show = showApp } = {}) {
  const x = rt?.engine?.x, action = String(args.action ?? "");
  if (os !== "darwin" || typeof x?.key !== "function") return { text: "error: not available here" };
  try {
    if (action === "new_tab" && args.browser) { // "a new tab in Safari": also when something else is in front
      const up = await show({ app: args.browser }, { rt });
      if (/^error/.test(up.text)) return up;
      await x.key(args.browser, "cmd+t");
      return { app: args.browser, text: `ok: Opened a new tab in ${args.browser === "Google Chrome" ? "Chrome" : args.browser}.` };
    }
    const f = args.app ? { bundle: String(args.app) } : await front(), app = f?.bundle || f?.name;
    if (!app || app === "com.solomon.macpilot") return { text: "error: no app is in front" };
    if (/^scroll_(up|down)$/.test(action)) {
      const pages = Math.min(20, Math.max(0.1, Number(args.pages) || 0.8));
      await x.scroll(app, undefined, action.slice(7), pages);
      return { app, text: "ok: Scrolled." };
    }
    if (action === "scroll_to") {
      const asked = String(args.text ?? "").trim();
      if (!asked) return { text: "error: scroll_to needs text" };
      const { at, words } = await partOf(x, app, asked);
      if (at.no || !at.shown) return { app, text: `error: ${at.no === "words" ? `the page never says "${words}" as text; look whether it uses another word` : "the part could not be brought up: scroll and look"}` };
      return { app, text: `ok: ${at.under ? `The part about ${words} is on the screen${at.heading ? `, under “${at.heading}”` : ""}.` : `The part “${at.heading}” is on the screen.`}` };
    }
    if (action === "play" || action === "pause" || action === "full_screen" || action === "leave_full_screen") {
      const player = /^pl|^pa/.test(action) ? PLAYERS[String(app).toLowerCase()] : null;
      if (player) {
        if ((await plays(player, run)) === (action === "play")) return { app, text: action === "play" ? "ok: It is playing." : "ok: It is paused." };
        await x.key(app, "space");
        return { app, text: "ok: Done." };
      }
      const what = action === "full_screen" ? FULL : action === "leave_full_screen" ? EXIT : PLAY, ax = await x.ax(app), i = playerButton(ax, what);
      // The button says what it would do: "Play" on a film that stands still. Asked to pause that, there is nothing to do.
      const says = i !== null && what === PLAY ? controls(ax).find((c) => c.index === i)?.names.find((n) => PLAY.test(n)) ?? "" : "";
      if (/^(?:play|lecture)(?!\/)/i.test(says) && action === "pause") return { app, text: "ok: It is paused." };
      if (/^pause/i.test(says) && action === "play") return { app, text: "ok: It is playing." };
      if (i !== null) { await x.click(app, i); return { app, text: action === "full_screen" ? "ok: Full screen." : "ok: Done." }; }
      if (action === "leave_full_screen") {
        const r = await whole(rt, app, false);
        if (r.was && !r.ok) return { text: `error: ${r.why}` };
        if (!r.was) await x.key(app, "Escape"); // a film that fills the page, not the window
        return { app, text: "ok: Done." };
      }
      if (action === "full_screen") { const r = await whole(rt, app, true); return r.ok ? { app, text: "ok: Full screen." } : { text: `error: ${r.why}` }; }
      return { text: `error: nothing in front has a ${action} button` };
    }
    if (action === "tab") {
      const want = String(args.name ?? "").toLowerCase(), hits = controls(await x.ax(app)).filter((c) => /tab|radio/.test(c.role) && c.names.some((n) => n.toLowerCase().includes(want)));
      if (!want || !hits.length) return { text: `error: no tab called ${args.name}` };
      await x.click(app, hits[0].index);
      return { app, text: `ok: The ${args.name} tab is in front.` };
    }
    if (action === "find" || action === "type") {
      const said = String(args.text ?? "");
      if (!said) return { text: "error: no words were given" };
      if (action === "find") { await x.key(app, "cmd+f"); await new Promise((k) => setTimeout(k, 150)); }
      await x.type(app, said);
      return { app, text: action === "find" ? `ok: Looking for “${said}”.` : "ok: Typed." };
    }
    if (action === "bookmark") {
      if (!BROWSER.test(app)) return { text: "error: that works in a browser only" };
      await x.key(app, "cmd+d"); await new Promise((k) => setTimeout(k, 350)); await x.key(app, "Return");
      return { app, text: "ok: The page is bookmarked." };
    }
    if (action === "close_tab") return { app, text: CLOSED[await closeTab(rt, x, app)] };
    const k = KEYS[action];
    if (!k) return { text: `error: unknown action ${action}` };
    if (/^(?:back|forward)$/.test(action) && WRITES.test(app)) return { text: "error: the app in front has no pages to go through; if a web page is meant, bring the browser to the front" };
    if (k[2] && !BROWSER.test(app)) {
      if (action !== "close_window") return { text: "error: that works in a browser only" };
      await x.key(app, "cmd+w");
    } else await x.key(app, k[0]);
    return { app, text: `ok: ${k[1]}` };
  } catch (e) { return { text: `error: ${e.message}` }; }
}

// What people say for each, whole sentences only.
const SAID = [
  [/^(?:scroll|go|move|page)(?: scroll)*(?: (?:the|this) page)? (up|down)(?: (?:a )?(?:bit|little)(?: more)?| more| again| some more)?$/, (m, t) => ({ action: `scroll_${m[1]}`, ...(/\b(?:bit|little)\b/.test(t) && { pages: 0.4 }) })],
  // "Scroll down to the part about Mars": the whole way in one step.
  [/^(?:(?:scroll|go|jump|move|skip)(?: (?:back|up|down))*|take me|show me|bring me) to (?:the |a )?(?:part|section|bit|paragraph|chapter|heading|place|passage)(?: (?:of|on|in) (?:the|this) (?:page|article))?(?: (?:about|on|called|named|titled|with|where (?:it|they) (?:talks?|says?|speaks?)(?: about| of)?|that (?:is about|talks about|says)))? (.+)$/, (m) => ({ action: "scroll_to", text: m[1].replace(/^(?:the|a|an|its|his|her|their) /, "") })],
  [/^keep scrolling(?: down)?$/, () => ({ action: "scroll_down" })],
  [/^(?:scroll|go) (?:all the way )?(?:back )?(?:up )?to the (top|bottom)(?: of (?:the|this) page)?$/, (m) => ({ action: m[1] })],
  [/^(?:close|shut) (?:this|the|that|the current) tab$/, () => ({ action: "close_tab" })],
  [/^(?:open|make|give me) (?:a|another) new tab$|^(?:open )?(?:a )?new tab$/, () => ({ action: "new_tab" })],
  [/^(?:open |make |give me )?(?:a |another )?new (?:(safari|chrome) tab|tab in (safari|(?:google )?chrome))$/, (m) => ({ action: "new_tab", browser: /safari/.test(m[1] ?? m[2]) ? "Safari" : "Google Chrome" })],
  [/^(?:reopen|bring back|open again|restore) (?:the|that|my) (?:last |closed |last closed )?(?:tab|page)(?:(?: that| which)? (?:i|you|we)(?:'ve|’ve| have)? (?:just |last )?(?:closed|shut))?(?: again)?$|^undo closing (?:the|that|this|my) (?:last )?(?:tab|page)$|^open the (?:last closed tab|tab (?:that )?(?:i|you) (?:have |just )*closed) again$/, () => ({ action: "reopen_tab" })],
  [/^(?:go to |switch to |show )?(?:the )?(next|previous|last) tab$/, (m) => ({ action: m[1] === "next" ? "next_tab" : "previous_tab" })],
  [/^(?:go )?back(?: a page| one page| to the (?:last|previous) page)?$/, () => ({ action: "back" })],
  [/^go forward(?: a page| one page)?$/, () => ({ action: "forward" })],
  [/^(?:reload|refresh)(?: (?:the|this|that|the current) (?:web ?)?(?:page|tab)| it| this)?$|^load (?:the|this|that) (?:page|tab) again$/, () => ({ action: "reload" })],
  [/^(?:make|put|play|go|open)?(?: (?:it|this|that|the video|(?:the|this|that) (?:window|app)))?(?: in| into| to)?(?: a)? ?full ?screen(?: mode)?$/, () => ({ action: "full_screen" })],
  [/^(?:exit|leave|get out of|close|stop|end) (?:the )?full ?screen(?: mode)?$/, () => ({ action: "leave_full_screen" })],
  [/^(pause|play|resume|unpause)(?: (?:it|this|that|the video|the music|the song))?$/, (m) => ({ action: m[1] === "pause" ? "pause" : "play" })],
  [/^(?:actual|normal) size$|^reset (?:the )?zoom$/, () => ({ action: "actual_size" })],
  [/^zoom (in|out)$/, (m) => ({ action: `zoom_${m[1]}` })],
  [/^(?:close|shut) (?:this|the|that) window$/, () => ({ action: "close_window" })],
  [/^minimi[sz]e(?: (?:this|the|that) window| it| this)?$/, () => ({ action: "minimise" })],
  [/^hide (?:this|the|that) (?:window|app)$/, () => ({ action: "hide" })],
  [/^undo(?: (?:that|this|it))?$/, () => ({ action: "undo" })], [/^redo(?: (?:that|this|it))?$/, () => ({ action: "redo" })],
  [/^(?:make|put|set) (?:it|this|that|the (?:text|word|words|selection)) (?:in )?(bold|italics?|underlined?)$|^(bold|underline) (?:it|this|that|the text)$/, (m) => ({ action: /^b/.test(m[1] ?? m[2]) ? "bold" : /^i/.test(m[1] ?? "") ? "italic" : "underline" })],
  [/^(?:(?:open|make|create|start) )?(?:a )?new (?:blank |empty )?(?:document|file)$/, () => ({ action: "new_document" })],
  [/^copy (?:that|this|it)$/, () => ({ action: "copy" })], [/^select (?:all|everything)$/, () => ({ action: "select_all" })],
];
export function inFront(t) {
  const s = String(t).toLowerCase().replace(/\s+/g, " ").trim();
  for (const [re, to] of SAID) { const m = re.exec(s); if (m) return to(m, s); }
  return null;
}
