// "Set the volume to eighty, no, seventy": a spoken value taken back at once. Models miss it now and then, so the app settles the plain
// cases before anyone reads the request: a number, time or day corrected right after it was said, a word said again after the same small
// word ("on food, no wait, on travel"), and a new name ("called Screens, no, call it Old Screens"). Anything less clear stays as spoken.
const NUM = "(?:\\d+(?:[.:]\\d+)?\\s*(?:%|percent|am|pm|a\\.m\\.|p\\.m\\.)?|(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -](?:one|two|three|four|five|six|seven|eight|nine))?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|a hundred)(?:\\s*(?:percent|am|pm|o'clock))?)";
const DAY = "(?:(?:next |this )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|tomorrow|today|tonight)";
const BACK = "(?:[\\s,.–—-]+(?:uh+|um+|er+|like))*[\\s,.–—-]+(?:(?:oh |um |uh )?(?:no|nah|sorry|i mean|actually|wait|scratch that|rather|make (?:it|that))[\\s,.–—-]+)+(?:(?:make|set) (?:it|that) (?:to |at |for )?|let's say |to |at |on |like |uh |um )*";
const RULES = [NUM, DAY].map((v) => new RegExp(`\\b${v}(?![\\w])(?:\\s+(?:at|on|for|to|in)\\b)?${BACK}(?=${v}(?![\\w]))`, "gi"));

const NO = "[\\s,.–—-]+(?:(?:uh+|um+|oh|er+)[\\s,]+)*(?:no|sorry|actually|i mean|scratch that)[\\s,.–—-]+(?:(?:wait|sorry|actually|i mean|uh+|um+|no)[\\s,.–—-]+)*";
const AGAIN = new RegExp(`\\b(on|in|at|to|for|from|with|by|about)\\s+((?:[\\p{L}\\d'-]+\\s+){0,2}?[\\p{L}\\d'-]+)${NO}\\1\\s+`, "giu");
const NAMED = new RegExp(`\\b(called|named)\\s+(?:(?:uh+|um+|like)[\\s,]+)*[^,.;]{1,40}?${NO}(?:call|name) it\\s+`, "giu");

// "The Roman Baths, the Fashion Museum, no, sorry, the Jane Austen Centre and …": one name of a list is taken back, the ones before it stay.
const WORD = "[\\p{L}\\d'’&-]+", NAME = `(?:(?:the|a|an|my|some)\\s+${WORD}|\\p{Lu}[\\p{L}\\d'’&-]*)(?:\\s+(?!(?:and|or|no|sorry|wait|is|are)\\b)${WORD}){0,4}`;
const TURNS = "[\\s,.–—-]+(?:(?:uh+|um+|oh|er+)[\\s,]+)*(?:(?:no|sorry|wait|actually|i mean)[\\s,.–—-]+(?:no|sorry|wait|actually|i mean)|(?:no|sorry|wait|actually)(?=[,.–—-]))[\\s,.–—-]+";
const LISTED = new RegExp(`(${WORD},\\s+(?:and\\s+)?)${NAME}${TURNS}(?=${NAME}(?:[,.!?]|\\s+(?:and|or|is|are)\\b|$))`, "gu");
/** "No. 1 Royal Crescent": how the recogniser writes "number one". It takes nothing back. */
export const numbered = (text) => String(text ?? "").replace(/(?<=[^\s.!?]\s+)No\.\s*(?=\d)/g, "Number ")
  .replace(/\bno,? weight\b(?=[\s,]+(?:on|at|to|for|in|the)\b)/gi, "no wait"); // "at, no wait, on Monday" as it is heard
/** A list of names with the one that was taken back left out. */
export const listed = (text) => numbered(text).replace(LISTED, "$1");

/** The request with a value that was corrected on the spot left out. */
export function settled(text) {
  return RULES.reduce((s, re) => s.replace(re, ""), numbered(text)).replace(AGAIN, "$1 ").replace(NAMED, "$1 ").replace(LISTED, "$1");
}
