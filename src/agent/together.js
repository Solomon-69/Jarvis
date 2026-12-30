// act_together: several act plans at the same time in one call, each with its own named cursor on
// screen. A deciding agent whose client runs tool calls one by one (Claude Code runs an MCP tool
// that is not read-only alone) still gets several cursors working at once. Plans run through the
// Runtime's lanes (src/lanes.js): plans on different apps overlap, pointer-only plans on one app
// (and Excel write/chart/note/icon plans) overlap with their gestures alternating whole, and a plan that
// types, presses keys or names element indices waits for its app.
import { segments } from "../fast/plan.js";

export const MAX_TOGETHER = 5;

const PLAN_KEYS = ["app", "steps", "until", "timeout_ms", "screenshot", "static_layout", "state", "max_width"];

export const TOGETHER_TOOL = {
  name: "act_together",
  description: "Run 2-5 act plans at the same time, each with its own named cursor on screen (cursor: a short label such as 音轨 or 素材). " +
    "Use it when the user wants several things done at once or asks for several mice or cursors. A part that a tool of its own does whole (sorting or renaming files, a table, a note, reminders, dates, settings) goes to that tool, " +
    "called in the same turn: calls of one turn run at the same time too, and by hand such a part took two to five times as long and was left half done. Two windows or two halves of one app are done one after the other with act (numbers count only for the window in front, so a plan for the window behind fails). Each plan takes act's fields (app, steps, until, " +
    "timeout_ms, screenshot, state, max_width). Plans on different apps run together; on one app, plans of only pointer steps (clicks by [x, y], " +
    "drag, shift, locate_click, wait, jianying) or Excel content steps (write, chart, note, icon) run together with their gestures alternating, and a plan that types, presses keys or clicks element indices " +
    "waits its turn there. Returns each plan's result under its cursor name. Guide: GET /guides/act_together/agent.md.",
  inputSchema: {
    type: "object", required: ["plans"],
    properties: {
      plans: {
        type: "array", minItems: 2, maxItems: MAX_TOGETHER,
        items: {
          type: "object", required: ["cursor", "app", "steps"],
          properties: {
            cursor: { type: "string", description: "Short name shown on this plan's cursor" },
            app: { type: "string" }, steps: { type: "array", items: { type: "object" } }, until: { type: "object" },
            timeout_ms: { type: "number" }, screenshot: { type: "boolean" }, state: { type: "string" }, max_width: { type: "number" },
          },
        },
      },
    },
  },
};

// The plans of an act_together call as [{cursor, plan}], or {error}.
export function togetherPlans(args = {}) {
  const list = Array.isArray(args.plans) ? args.plans : null;
  if (!list || list.length < 1) return { error: "plans must be a list of 2-5 act plans" };
  if (list.length > MAX_TOGETHER) return { error: `at most ${MAX_TOGETHER} plans run together` };
  const out = [];
  for (const [i, p] of list.entries()) {
    if (!p || typeof p !== "object" || typeof p.app !== "string" || !p.app || !Array.isArray(p.steps)) return { error: `plan ${i + 1} needs app and steps` };
    const cursor = String(p.cursor ?? "").trim().slice(0, 24) || String(i + 1);
    out.push({ cursor, plan: Object.fromEntries(PLAN_KEYS.filter((k) => k in p).map((k) => [k, p[k]])) });
  }
  return { plans: out };
}

export const drawsIn = (plans) => plans.some(({ plan }) => plan.steps.some((s) => s && typeof s === "object" && "draw" in s));

/** Does a step name a place in a window by its numbers ([x, y])? Then no window may be moved before it. */
export const byPlace = (plans) => plans.some(({ plan }) => /\[\s*-?\d+(?:\.\d+)?\s*,\s*-?\d/.test(JSON.stringify(plan.steps)));

const SHORT = ["open", "press", "keys", "times"];
/** One plan that may hold the short steps of the `own` tool ({open: "Maps", search: "Lyon"}, {open: "https://…"}): opened through `open(args)`, the
 * rest through `act(plan)`, one after the other in this plan. 30 December 2026: the AI writes them here too, and both parts failed. */
export async function runShort(plan, { act, open }) {
  const { list } = segments(plan.app, plan.steps);
  if (!list || !plan.steps.some((s) => s && SHORT.some((k) => k in s)) || list.some((s) => s.look)) return act(plan);
  const { until, screenshot, ...rest } = plan;
  let last = null;
  for (const [i, s] of list.entries()) {
    const end = i === list.length - 1;
    last = s.open ? await open(s.open) : await act({ ...rest, app: s.app, steps: s.steps, ...(end && until && { until }), ...(end && screenshot && { screenshot }) });
    if (last?.isError) return last;
  }
  return last;
}

// Runs every plan at once through runOne(plan, cursor) (an MCP act result) and joins the results:
// one text block per plan, headed by its cursor name, then any screenshots.
export async function actTogether(plans, runOne) {
  const t0 = Date.now();
  const results = await Promise.all(plans.map(({ plan, cursor }) => runOne(plan, cursor).catch((e) => (
    { content: [{ type: "text", text: `jarvis act failed: ${e.message}` }], isError: true }))));
  const content = [{ type: "text", text: `${plans.length} plans ran together in ${Date.now() - t0} ms.` }];
  results.forEach((r, i) => {
    const text = r.content?.find((c) => c.type === "text")?.text ?? "";
    content.push({ type: "text", text: `[${plans[i].cursor}] ${r.isError ? "FAILED " : ""}${text}` });
    for (const c of r.content ?? []) if (c.type === "image") content.push(c);
  });
  return { content, isError: results.some((r) => r.isError) };
}
