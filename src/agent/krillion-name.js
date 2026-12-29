// The game "Krillion" (krillion.io) and its best answer, "One in a Krillion", as a microphone hears them: "Play Krillian" (Solomon, 27 Dec 2026),
// "crillion", "carillion", "one in a million". No dictionary has the name, so the ear writes the nearest word it knows.
// Spellings that are no English word are the game wherever they stand; real words only where a game is opened or played, or in "the one in a … answer".
const PLAYS = "(?:play|open|start|launch|go to|go on|try|win|do)(?: (?:today['’]?s|the|a|me|my|some|a game of|the game(?: of)?|the daily))*";
const NEVER_A_WORD = /\b(?:c|k|ck|q)r[iy]l+[iy]?[aeo]n+s?\b|\b(?:c|k)r[iy]ll? (?:ian|ion|yon|in)\b|\bk[ae]r[iy]ll?[iy][aeo]n\b/gi;
const NEAR = "(?:c[ao]r[iy]ll?i?[ao]n|gr[iy]ll?i[ao]n|g[aeo]r[iy]ll?i?[ao]n|qu[iy]ll?i[ao]n|trillion|brillion|krill|crillon)";
const OPENED = new RegExp(`\\b(${PLAYS}) ${NEAR}(?=\\W*$|[,.;!?]| (?:and|then|for me|please|in safari|in chrome|today|now|again|dot io|\\.io)\\b)`, "gi");
const ONE_IN = new RegExp(`\\bone in (?:a|the) (?:${NEAR}|million|billion|krillion)(?= (?:answer|game|puzzle|today|quiz))`, "gi");
const PLAY_ONE = new RegExp(`\\b(${PLAYS}) one in (?:a|the) (?:${NEAR}|million|billion)\\b`, "gi");

export const krillionName = (text) => String(text ?? "")
  .replace(NEVER_A_WORD, "Krillion").replace(PLAY_ONE, "$1 One in a Krillion").replace(ONE_IN, "One in a Krillion").replace(OPENED, "$1 Krillion");
