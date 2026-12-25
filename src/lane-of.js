// Which lane one observe or act takes (lanes.js): its app, alone or shared, or the whole desktop.
import { SHEET_STEPS } from "./sheetwrite.js";
import { needsFront } from "./keyguard.js";

// The lane of one observe or act: its app; alone on the whole desktop when a step draws with the
// real mouse or the plan drives WeChat in the foreground (keyguard.js); shared with other plans on the app when every step is pointer-only (coordinates,
// drags, vision clicks, shifts by AX text, waits). Typing and keys go to the app's focused
// element, and element indices change with any AX dump of the app, so those plans run alone on it
// (indexed: the indices must come from this agent's own last read of the app). A single-screen app
// (Device Hub streams one physical iPhone) is never shared: every tap changes the one screen the
// other agent's plan was made for, so its plans run whole, one after another.
export function laneOf(name, args = {}) {
  const steps = name === "act" && Array.isArray(args.steps) ? args.steps.filter((s) => s && typeof s === "object") : [];
  const exclusive = steps.some((s) => "draw" in s) || needsFront(args.app, steps);
  const shared = name === "act" && !exclusive && steps.length > 0 && steps.every(pointerOnly) && !singleScreen(args.app);
  const indexed = steps.some((s) => ("click" in s && !Array.isArray(s.click)) || ("scroll" in s && !Array.isArray(s.scroll?.target)));
  return { app: typeof args.app === "string" && args.app ? args.app : null, exclusive, shared, indexed };
}

const SINGLE_SCREEN = ["com.apple.dt.devices", "device hub", "devicehub"];
export function singleScreen(app) {
  const s = String(app ?? "").trim().toLowerCase();
  const base = (s.split("/").filter(Boolean).pop() ?? "").replace(/\.app$/, "");
  return SINGLE_SCREEN.includes(s) || SINGLE_SCREEN.includes(base);
}

function pointerOnly(s) {
  if ("click" in s) return Array.isArray(s.click);
  if ("scroll" in s) return Array.isArray(s.scroll?.target);
  // Excel content steps: each Excel call is atomic and needs no focus, so agents writing one sheet interleave.
  return ["drag", "strokes", "locate_click", "shift", "wait", "jianying", ...SHEET_STEPS].some((k) => k in s);
}
