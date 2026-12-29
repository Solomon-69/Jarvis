// Words that mean nothing but "stop": the task at work ends at once and no model is asked (Solomon, 29 Dec 2026: "wait", "pause", "stop",
// "leave GeoGuessr", "hold on" and everything like them). Until then only "stop", "cancel" and "abort" did; "wait" went to the AI as a correction.
// More words behind them make them something else: "stop the music", "wait until it has loaded", "pause the video".
// The app has the same pattern (WakePhrase.swift, `halting`), so that it need not ask the service; test/halt.test.js holds the two together.
const WHILE = "(?: (?:for )?(?:a|one|just a) (?:second|sec|moment|minute|bit))?";
const HALTS = `(?:stop|pause|freeze|halt|cancel|abort)(?: (?:it|that|this|everything|there|right there|the game|the task))?|(?:stop|quit) (?:playing|working|doing that|what you're doing)|(?:wait|hold on|hang on|hold up|hold it|one moment|just a moment)${WHILE}|(?:that's |ok )?enough|leave (?:the game|geo ?guess+e?r)|arrete(?: toi| tout| ca)?|attends|annule|para|espera|detente|cancela|warte|halt an`;
const ROUND = "ok|okay|no|hey|oh|please|now|right now|jarvis";
export const HALTING = `^(?:(?:${ROUND}) )*(?:${HALTS})(?: (?:${HALTS}|${ROUND}))*$`;

const re = new RegExp(HALTING);
const plain = (text) => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}']+/gu, " ").trim();
export const haltsNow = (text) => re.test(plain(text));
