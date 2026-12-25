// "Set the volume to eighty, no, seventy": a spoken value taken back at once. Models miss it now and then, so the app settles the plain
// cases before anyone reads the request: a number, time or day corrected right after it was said. Anything less clear stays as spoken.
const NUM = "(?:\\d+(?:[.:]\\d+)?\\s*(?:%|percent|am|pm|a\\.m\\.|p\\.m\\.)?|(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -](?:one|two|three|four|five|six|seven|eight|nine))?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|a hundred)(?:\\s*(?:percent|am|pm|o'clock))?)";
const DAY = "(?:(?:next |this )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|tomorrow|today|tonight)";
const BACK = "(?:[\\s,.–—-]+(?:uh+|um+|er+|like))*[\\s,.–—-]+(?:(?:oh |um |uh )?(?:no|nah|sorry|i mean|actually|wait|scratch that|rather|make (?:it|that))[\\s,.–—-]+)+(?:(?:make|set) (?:it|that) (?:to |at |for )?|let's say |to |at |on |like |uh |um )*";
const RULES = [NUM, DAY].map((v) => new RegExp(`\\b${v}(?![\\w])${BACK}(?=${v}(?![\\w]))`, "gi"));

/** The request with a value that was corrected on the spot left out. */
export function settled(text) {
  return RULES.reduce((s, re) => s.replace(re, ""), String(text ?? ""));
}
