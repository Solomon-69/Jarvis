// The microphone writes "GeoGuessr" in many ways: 7 of 30 plain "Play GeoGuessr" in ten voices came as something no list had ("Geaguesser", "Play J Guesser",
// "Jigasa", "Plagiaser", 30 Dec 2026), and then the AI played by hand, without the tool that plays well and stays off the lists. Told by the sound:
// a soft g or j with vowels, then g, a vowel, s and an ending. "Play" before it is sometimes swallowed into "plague" or "plaggy".
const SOUND = /\b(?!(?:good|great|just|get|got|gas|gear|join|gold)\b)(?:[gj][aeiouy][a-z]{0,2}|deo|gee|[gj])[ -]?g(?:ue|a|e|u)s+(?:e?rs?|a)\b|\bgeo[ -]?gu?ess?\b/gi;
const ONLY_END = /\b(play (?:(?:a|one|another) (?:game|round) of |some )?)gu?ess(?:er|a)\b(?=\W*(?:$|and\b|then\b|on\b|please\b))/gi;

/** The same words, with the game's name as it is written. */
export const withGameName = (words) => String(words ?? "")
  .replace(/^(\W*(?:(?:hey )?jarvis\W+)?)plagi?a?s+er(?=\W*$)/i, "$1play GeoGuessr")
  .replace(SOUND, "GeoGuessr")
  .replace(/^(\W*(?:(?:hey )?jarvis\W+)?)plag(?:ue|gy|g)?(?= GeoGuessr\b| gu?ess(?:er|a)\b)/i, "$1play")
  .replace(ONLY_END, "$1GeoGuessr");
