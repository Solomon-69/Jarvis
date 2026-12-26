// A plain question with no AI to ask: none is connected, or none can be reached. The small model of macOS itself answers it, on this Mac and
// without the internet (native OwnAnswer.swift), and says so. Anything else is told plainly: what Jarvis does alone, and what needs an AI.

const ASKS = /^(?:what|who|whose|whom|when|where|why|how|which|is|are|was|were|does|do|did|can|could|should|will|tell me|explain|translate|define|spell|name|describe|give me|write (?:me )?(?:a|an) (?:short )?(?:poem|joke|sentence|haiku|limerick)|tell a joke|qu(?:e|i|oi|el|elle)|comment|pourquoi|où|combien|cu[aá]l|qui[eé]n|c[oó]mo|por qu[eé]|d[oó]nde)\b/i;
/** Words that make it something about this Mac or about now, which the small model cannot know. */
const NOT_KNOWN = /\b(?:my|this|here|screen|page|file|folder|email|mail|calendar|today|tonight|tomorrow|now|news|weather|price|score|latest|current|currently)\b/i;
export const plainQuestion = (said) => ASKS.test(String(said).trim()) && !NOT_KNOWN.test(said) && String(said).length < 400;

export const NEEDS_AI = "That needs an AI, and none can be reached now. I can still open, close and arrange apps, press and type, search the web, make notes, events and reminders, do sums and change settings. To connect one: Settings, Model.";

export async function runOwnAnswer({ question }, { rt } = {}) {
  const r = await rt.executor.op("answer", { question: String(question ?? "") }, 15_000).catch((e) => ({ missing: e.message }));
  return { text: r.text ? `ok: ${r.text}` : "no answer" };
}

/** The plan for a question that no brain can take (instant.js startInstant), or null. */
export function ownAnswerPlan(said, rt, { free = false } = {}) { // free: a downloaded model takes what the small one does not know
  if (process.platform !== "darwin" || typeof rt?.executor?.op !== "function" || !plainQuestion(said)) return null;
  return { rounds: [[{ name: "own_answer", args: { question: String(said) } }]], check: (t) => { const r = String(t.at(-1) ?? ""); return /^ok: /.test(r) ? { ok: true, text: `${r.slice(4)} (Answered by this Mac's own small model.)` } : { ok: !free, text: `NOT DONE: ${NEEDS_AI}` }; }, alone: true };
}
