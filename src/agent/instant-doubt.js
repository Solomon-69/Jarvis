// A quick plan is thrown away when its words hold more than it does: "make a folder called Trip on the desktop and move the photos into it"
// is not one folder with a long name. The brain takes such a request; it is slower by a second or two and gets all of it right.
const VERB = "open|close|share|send|e-?mail|text|call|move|delete|remove|put|save|copy|paste|print|tell|show|read|play|turn|set|make|create|add|rename|lock|quit|start|stop|write|draw|attach|post";
const MORE = new RegExp(`(?:,|\\band|\\bthen)\\s+(?:then\\s+|also\\s+)?(?:${VERB})\\b(?!\\s*$)`, "i");
/** To be thought up, not taken down: "write a poem about snow". */
const COMPOSE = /^(?:(?:a|an|the|me an?|some)\s+)?(?:\w+\s+){0,2}(?:poem|haiku|story|song|joke|letter|essay|summary|speech|e-?mail|recipe|plan|list|checklist|itinerary|agenda|outline|menu|ideas|quiz|review|description|paragraphs?|sentences?|words)\b.{0,40}\b(?:about|on|for|of|to|from)\b/i;
const REPEATS = /\b(?:every|each)\s*(?:day|week|month|year|other|morning|evening|night|\w+day)?\s*$|\b(?:when|whenever|once|after|before|as soon as) (?:i|we|he|she|they|the|my)\b/i;
const VAGUE_FILE = /^(?:the |my )?(?:newest|latest|last|oldest|biggest|largest|smallest|most recent)\b/i;
/** "Search my emails for …", "google that", "search Wikipedia for Rome": not words for a search of the whole web. */
const NOT_WEB = /^my\s|^(?:that|this|it|them|him|her|these|those)$|^(?:wikipedia|reddit|ebay|amazon|youtube|github|instagram|tiktok|pinterest|netflix|spotify|linkedin|x|twitter|facebook|imdb|google maps)\s+for\s|^(?:on|in)\s+(?:the\s+)?[\p{L}]+$|^(?:on|in) (?:wikipedia|reddit|ebay|amazon|youtube|github)\b/iu;
const FREE = ["text", "title", "name", "search", "query", "list"];

// "Look up on Wikipedia how high these mountains are, Kilimanjaro, Mont Blanc, and put them in a table" is work, not the words of a search: it
// was searched for as a whole, and the work was never begun (26 Dec 2026). A search is a few words without a question or a next thing to do.
const WORK = /\b(?:put|write|make|add|compare|sort|save|copy|paste|tell|give|send|list|note|fill|build|create|draw|calculate|check|use|leave|read|summari[sz]e|translate)\s+(?:them|it|me|that|this|these|those|the|a|an|down|up|both|all|each|every|out|in|into)\b/i;
const QUESTION = /\b(?:how|what|which|who|when|where|why|whether)\b/i, MOST_WORDS = 9;
export const isWork = (what, text) => WORK.test(what) || what.split(/\s+/).length > MOST_WORDS || (QUESTION.test(what) && !/\bfor\s+["“]?(?:how|what|which|who|when|where|why)\b/i.test(text)) || (what.match(/,/g) ?? []).length > 1;

// "a note called Invitation, asking Ivo along, saying when it is and telling him the food is safe" (27 Dec 2026: these very words became the
// note): what the note is to do, not what it says. "a note called Milk: tell Anna" has no comma before such a word and stays quick.
const ABOUT_IT = /(?:,|\band)\s+(?:and\s+)?(?:asking|telling|inviting|thanking|reminding|explaining|describing|listing|naming|comparing|giving|showing|answering|apologi[sz]ing|mentioning|suggesting|warning|saying (?:when|where|what|who|why|how|which|that))\b/i;

/** Does this quick plan leave out, or take literally, a part of the request? */
export function doubtful(plan) {
  return (plan?.rounds ?? []).flat().some(({ name, args = {} }) => {
    if (FREE.some((k) => typeof args[k] === "string" && MORE.test(args[k]))) return true;
    if (name === "new_note" && (COMPOSE.test(args.text ?? "") || ABOUT_IT.test(args.text ?? ""))) return true;
    if (name === "reminders" && REPEATS.test(args.title ?? "")) return true;
    if (name === "open_app" && args.search && (NOT_WEB.test(args.search) || isWork(args.search, `for ${args.search}`))) return true;
    if (args.action === "make_list" && /\s(?:with|containing|and add)\s/i.test(args.list ?? "")) return true;
    return name === "mac_files" && VAGUE_FILE.test(args.path ?? "");
  });
}
