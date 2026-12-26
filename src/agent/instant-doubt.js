// A quick plan is thrown away when its words hold more than it does: "make a folder called Trip on the desktop and move the photos into it"
// is not one folder with a long name. The brain takes such a request; it is slower by a second or two and gets all of it right.
const VERB = "open|close|share|send|e-?mail|text|call|move|delete|remove|put|save|copy|paste|print|tell|show|read|play|turn|set|make|create|add|rename|lock|quit|start|stop|write|draw|attach|post";
const MORE = new RegExp(`(?:,|\\band|\\bthen)\\s+(?:then\\s+|also\\s+)?(?:${VERB})\\b(?!\\s*$)`, "i");
/** To be thought up, not taken down: "write a poem about snow". */
const COMPOSE = /^(?:(?:a|an|the|me an?|some)\s+)?(?:\w+\s+){0,2}(?:poem|haiku|story|song|joke|letter|essay|summary|speech|e-?mail|recipe|plan|review|description|paragraphs?|sentences?|words)\b.{0,40}\b(?:about|on|for|of|to|from)\b/i;
const REPEATS = /\b(?:every|each)\s*(?:day|week|month|year|other|morning|evening|night|\w+day)?\s*$|\b(?:when|whenever|once|after|before|as soon as) (?:i|we|he|she|they|the|my)\b/i;
const VAGUE_FILE = /^(?:the |my )?(?:newest|latest|last|oldest|biggest|largest|smallest|most recent)\b/i;
const NEAR = /^my\s/i;
const FREE = ["text", "title", "name", "search", "query", "list"];

/** Does this quick plan leave out, or take literally, a part of the request? */
export function doubtful(plan) {
  return (plan?.rounds ?? []).flat().some(({ name, args = {} }) => {
    if (FREE.some((k) => typeof args[k] === "string" && MORE.test(args[k]))) return true;
    if (name === "new_note" && COMPOSE.test(args.text ?? "")) return true;
    if (name === "reminders" && REPEATS.test(args.title ?? "")) return true;
    if (name === "open_app" && NEAR.test(args.search ?? "")) return true;
    return name === "mac_files" && VAGUE_FILE.test(args.path ?? "");
  });
}
