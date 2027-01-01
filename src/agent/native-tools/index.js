// Registry and dispatcher for structured native-app fast-path tools.
// Each tool is intent-gated in toolsFor() so unrelated runs see zero extra tool schemas.
import { runGeo } from "./geo.js";
import { krillion } from "./krillion.js"; import { runChess } from "./chess.js";
import { runRace } from "./race.js";
import { runTiles } from "./tiles.js";
import { DRAW_HELP, DRAW_PROPERTIES, runDraw, wantsPicture } from "./draw.js";
import { platform } from "../../platform/index.js";
import { APPEARANCE_HELP, APPEARANCE_PROPERTIES, runAppearance, wantsAppearance } from "./appearance.js";
import { FILES_HELP, FILES_PROPERTIES, runFiles, wantsFiles } from "./files.js";
import {
  NUMBERS_HELP, NUMBERS_PROPERTIES, PAGES_HELP, PAGES_PROPERTIES, TEXTEDIT_HELP, TEXTEDIT_PROPERTIES,
  runNumbers, runPages, runTextEdit, wantsNumbers, wantsPages, wantsTextEdit,
} from "./iwork.js";
import { KEYNOTE_HELP, KEYNOTE_PROPERTIES, runKeynote, wantsKeynote } from "./keynote.js";
import { MAC_SETTINGS_HELP, MAC_SETTINGS_PROPERTIES, runMacSettings, wantsMacSettings } from "./macsettings.js";
import { POPUP_HELP, POPUP_PROPERTIES, runPopup, wantsPopup } from "./popup.js";
import { BLOCKED_HELP, BLOCKED_PROPERTIES, runBlockedApp, wantsBlockedApp } from "./blocked-app.js";
import { ONSHAPE_HELP, ONSHAPE_PROPERTIES, runOnshape, wantsOnshape } from "../../onshape/tool.js";
import { runOwnAnswer } from "../own-answer.js";
import { runPressNamed } from "./press-named.js";
import { COMMAND_HELP, COMMAND_PROPERTIES, runCommand, wantsCommand } from "./command.js";
import { runPressHere } from "./press-here.js";
import { SOUND_HELP, SOUND_PROPERTIES, runSoundRule, wantsSound } from "../sound-rules.js";
import { runFirstRule } from "./first-rule.js";
import { runWhichOnes } from "./which-ones.js"; import { runPlayGame } from "./play-game.js"; import { runLookUp } from "./look-up.js"; import { runSavePdf } from "./save-pdf.js"; import { runTwoWindows } from "./two-windows.js";
import { runShowApp, runShowPlace } from "../live/show-app.js";
import { runSearchTab } from "../live/search-tab.js";
import { runPickResult, runWebGo, runWebThere } from "../live/web-tools.js";
import { setSubject } from "../subject.js";
import { runAppWeb } from "./app-web.js";
import { runMac } from "./mac.js";
import { runMacFiles } from "./mac-files.js";
import { NOTES_HELP, NOTES_PROPERTIES, runNotes, wantsNotes } from "./notes.js";
import { NOTES_FIND_HELP, NOTES_FIND_PROPERTIES, runNotesFind } from "./notes-find.js";
import { TABLE_HELP, TABLE_PROPERTIES, runMakeTable } from "./make-table.js";
import { PLAN_HELP, PLAN_PROPERTIES, runMakePlan } from "./make-plan.js";
import { MATH_HELP, MATH_PROPERTIES, runMath } from "./math-tool.js";
import { DATES_HELP, DATES_PROPERTIES, runDates } from "./dates.js";
import { DOCUMENT_HELP, DOCUMENT_PROPERTIES, runDocument } from "./document.js";
import { CALENDAR_HELP, CALENDAR_PROPERTIES, runCalendar } from "./calendar.js";
import { wantsCalendar, wantsDates, wantsDocument, wantsMath, wantsPlan, wantsSlides, wantsTable } from "./wants.js";
import { QUICKTIME_HELP, QUICKTIME_PROPERTIES, runQuickTime, wantsQuickTime } from "./quicktime.js";
import { REMEMBER_HELP, REMEMBER_PROPERTIES, runRemember, wantsRemember } from "./remember.js";
import { REMINDERS_HELP, REMINDERS_PROPERTIES, runReminders, wantsReminders } from "./reminders.js";
import { SLIDES_HELP, SLIDES_PROPERTIES, runSlides } from "./slides.js";
import { SHORTCUTS_HELP, SHORTCUTS_PROPERTIES, runShortcuts, wantsShortcuts } from "./shortcuts.js";
import { CLOSE_OPENED_HELP, CLOSE_OPENED_PROPERTIES, runCloseOpened, wantsClosed } from "../opened.js";
import { IN_FRONT_HELP, IN_FRONT_PROPERTIES, runInFront, wantsInFront } from "./in-front.js";
import { LOGIN_HELP, LOGIN_PROPERTIES, runLogin } from "./login.js";
import { HANDOVER_HELP, HANDOVER_PROPERTIES, runHandover } from "./handover.js";

const fn = (name, description, properties, required) =>
  ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });

const SPECS = [
  { name: "remember", os: "both", wants: wantsRemember, help: REMEMBER_HELP, props: REMEMBER_PROPERTIES, req: [], run: runRemember },
  { name: "system_appearance", os: "both", wants: wantsAppearance, help: APPEARANCE_HELP, props: APPEARANCE_PROPERTIES, req: ["mode"], run: runAppearance },
  { name: "mac_settings", os: "darwin", wants: wantsMacSettings, help: MAC_SETTINGS_HELP, props: MAC_SETTINGS_PROPERTIES, req: [], run: runMacSettings },
  { name: "system_popup", os: "darwin", wants: wantsPopup, help: POPUP_HELP, props: POPUP_PROPERTIES, req: ["action"], run: runPopup },
  { name: "open_blocked_app", os: "darwin", wants: wantsBlockedApp, help: BLOCKED_HELP, props: BLOCKED_PROPERTIES, req: ["app"], run: runBlockedApp },
  { name: "run_command", os: "darwin", wants: wantsCommand, help: COMMAND_HELP, props: COMMAND_PROPERTIES, req: ["program"], run: (args) => runCommand(args) },
  { name: "files", os: "both", wants: wantsFiles, help: FILES_HELP, props: FILES_PROPERTIES, req: ["action", "path"], run: runFiles },
  { name: "new_note", os: "darwin", wants: wantsNotes, help: NOTES_HELP, props: NOTES_PROPERTIES, req: ["text"], run: runNotes },
  { name: "notes", os: "darwin", wants: wantsNotes, help: NOTES_FIND_HELP, props: NOTES_FIND_PROPERTIES, req: [], run: runNotesFind },
  { name: "calendar", os: "darwin", wants: wantsCalendar, help: CALENDAR_HELP, props: CALENDAR_PROPERTIES, req: ["action"], run: runCalendar },
  { name: "document", os: "darwin", wants: wantsDocument, help: DOCUMENT_HELP, props: DOCUMENT_PROPERTIES, req: ["title"], run: runDocument },
  { name: "make_table", os: "both", wants: wantsTable, help: TABLE_HELP, props: TABLE_PROPERTIES, req: ["to"], run: runMakeTable },
  { name: "make_plan", os: "both", wants: wantsPlan, help: PLAN_HELP, props: PLAN_PROPERTIES, req: ["to"], run: (args, ctx) => runMakePlan(args, { signal: ctx?.signal }) },
  { name: "slides", os: "darwin", wants: wantsSlides, help: SLIDES_HELP, props: SLIDES_PROPERTIES, req: [], run: runSlides },
  { name: "check_dates", os: "both", wants: wantsDates, help: DATES_HELP, props: DATES_PROPERTIES, req: ["events"], run: runDates },
  { name: "calculate", os: "both", wants: wantsMath, help: MATH_HELP, props: MATH_PROPERTIES, req: ["expression"], run: runMath },
  { name: "reminders", os: "darwin", wants: wantsReminders, help: REMINDERS_HELP, props: REMINDERS_PROPERTIES, req: ["action"], run: runReminders },
  { name: "shortcuts", os: "darwin", wants: wantsShortcuts, help: SHORTCUTS_HELP, props: SHORTCUTS_PROPERTIES, req: ["action"], run: runShortcuts },
  { name: "numbers", os: "darwin", wants: wantsNumbers, help: NUMBERS_HELP, props: NUMBERS_PROPERTIES, req: ["action"], run: runNumbers },
  { name: "pages", os: "darwin", wants: wantsPages, help: PAGES_HELP, props: PAGES_PROPERTIES, req: ["action", "text"], run: runPages },
  { name: "textedit", os: "darwin", wants: wantsTextEdit, help: TEXTEDIT_HELP, props: TEXTEDIT_PROPERTIES, req: ["action"], run: runTextEdit },
  { name: "quicktime", os: "darwin", wants: wantsQuickTime, help: QUICKTIME_HELP, props: QUICKTIME_PROPERTIES, req: ["action"], run: runQuickTime },
  { name: "close_opened", os: "darwin", wants: wantsClosed, help: CLOSE_OPENED_HELP, props: CLOSE_OPENED_PROPERTIES, req: [], run: runCloseOpened },
  { name: "in_front", os: "darwin", wants: wantsInFront, help: IN_FRONT_HELP, props: IN_FRONT_PROPERTIES, req: ["action"], run: runInFront },
  { name: "sound_rule", os: "darwin", wants: wantsSound, help: SOUND_HELP, props: SOUND_PROPERTIES, req: [], run: runSoundRule },
  { name: "onshape_model", os: "darwin", wants: wantsOnshape, help: ONSHAPE_HELP, props: ONSHAPE_PROPERTIES, req: [], run: (args) => runOnshape(args) },
  // Always offered: a check only the user may pass can appear in any task (handover.js).
  { name: "hand_to_user", os: "both", wants: () => true, help: HANDOVER_HELP, props: HANDOVER_PROPERTIES, req: ["reason"], run: runHandover },
  { name: "login", os: "darwin", wants: () => true, help: LOGIN_HELP, props: LOGIN_PROPERTIES, req: [], run: runLogin },
  { name: "draw_picture", os: "darwin", wants: wantsPicture, help: DRAW_HELP, props: DRAW_PROPERTIES, req: ["subject"], run: runDraw },
  { name: "keynote", os: "darwin", wants: wantsKeynote, help: KEYNOTE_HELP, props: KEYNOTE_PROPERTIES, req: ["action"], run: runKeynote },
];

// Run by instant requests only (instant.js): no model is offered it.
const INSTANT_ONLY = [{ name: "tiles", os: "darwin", run: (args, ctx) => runTiles(args, ctx) }, { name: "race", os: "darwin", run: (args, ctx) => runRace(args, ctx) }, { name: "krillion", os: "darwin", run: async (args, ctx) => ({ text: await krillion(args, ctx) }) }, { name: "chess", os: "darwin", run: (args, ctx) => runChess(args, ctx) }, { name: "geo", os: "darwin", run: (args, ctx) => runGeo(args, ctx) }, { name: "save_pdf", os: "darwin", run: (args, ctx) => runSavePdf(args, ctx) }, { name: "two_windows", os: "darwin", run: (args, ctx) => runTwoWindows(args, ctx) }, { name: "look_up", os: "darwin", run: (args, ctx) => runLookUp(args, ctx) }, { name: "play_game", os: "darwin", run: runPlayGame }, { name: "which_ones", os: "darwin", run: runWhichOnes }, { name: "own_answer", os: "darwin", run: runOwnAnswer }, { name: "app_web", os: "darwin", run: runAppWeb }, { name: "press_named", os: "darwin", run: runPressNamed }, { name: "press_here", os: "darwin", run: runPressHere }, { name: "first_rule", os: "darwin", run: runFirstRule }, { name: "web_go", os: "darwin", run: runWebGo }, { name: "search_tab", os: "darwin", run: runSearchTab }, { name: "show_place", os: "darwin", run: runShowPlace }, { name: "show_app", os: "darwin", run: runShowApp }, { name: "web_there", os: "darwin", run: runWebThere }, { name: "pick_result", os: "darwin", run: runPickResult }, { name: "mac", os: "darwin", run: runMac }, { name: "mac_files", os: "darwin", run: runMacFiles }];

const BY_NAME = new Map([...SPECS, ...INSTANT_ONLY].map((s) => [s.name, s]));

export const nativeTools = (os = platform.name) =>
  SPECS.filter((s) => s.os === "both" || s.os === os).map((s) => fn(s.name, s.help, s.props, s.req));

export const hiddenNativeTools = (messages, os = platform.name) =>
  SPECS.filter((s) => (s.os !== "both" && s.os !== os) || !s.wants(messages)).map((s) => s.name);

export const isNativeTool = (name) => BY_NAME.has(name);

// What a run hands its native tools: the AgentRun goes in `agent`. `run` is each tool's command runner (sh.js exec by
// default, which osascript sends to its resident worker), so it is set only when the run carries one (tests).
export const nativeContext = (agent, signal) => ({ rt: agent.rt, agent, signal, ...(agent.nativeExec && { run: agent.nativeExec }) });

/** What "it" means in the next sentence (agent/subject.js). */
function noteSubject(name, args) {
  if (name === "new_note") setSubject({ note: String(args.text).trim().split("\n")[0] });
  else if (name === "notes" && args.add_to) setSubject({ note: String(args.add_to) });
  else if (name === "reminders" && args.action === "add") setSubject({ reminder: String(args.title) });
  else if (name === "calendar" && args.action === "add" && /^\d{4}-\d\d-\d\d/.test(args.start ?? "")) setSubject({ event: { title: String(args.title), day: args.start.slice(0, 10) } });
}

export async function runNativeTool(name, args, ctx = {}) {
  const spec = BY_NAME.get(name);
  if (!spec) return { text: `error: unknown native tool ${name}` };
  if (spec.os !== "both" && spec.os !== (ctx.os ?? platform.name)) {
    return { text: `error: ${name} is not available on this OS` };
  }
  const out = await spec.run(args, ctx);
  if (/^ok/.test(out?.text ?? "")) noteSubject(name, args);
  return out;
}
