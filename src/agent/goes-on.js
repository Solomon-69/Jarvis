// "Not done" is no end while Jarvis itself can still go on. A game that had to reach the full score was left after five minutes with "I can't
// place it closely enough, so I've stopped there" (27 Dec 2026), and nobody had told it to stop. The answer goes back once, or, when the user
// asked to go on until something is reached, again and again as long as something was tried in between. What only the user can do ends it at once.
import { SAID_PLAY } from "../rules/words.js";
const LASTS = /\b(?:until|till|as long as|as often as|keep (?:going|trying|playing|at it)|don't (?:stop|give up)|every (?:single )?(?:round|level|one)|all (?:the )?(?:rounds|levels|points)|flawless|perfect (?:game|score)|full (?:score|marks|points)|maximum|begin a(?: fresh|nother| new)|start (?:over|again|a new|another)|\d[\d,. ]*(?:thousand)? points|jusqu'à|hasta que|bis (?:du|es|alles))\b/i;
const THEIRS = /\b(?:password|passcode|passwort|mot de passe|contraseña|sign(?:ed)?[ -]?in|log(?:ged)?[ -]?in|account|touch ?id|face ?id|permission|allow|access|switch(?:ed)? on|verification|captcha|robot|human|code|pay|payment|card|buy|paid|subscription|licen[cs]e|confirm|you (?:asked|told|said) me (?:not|to stop)|you stopped|high-risk|not allowed|never do|won't)\b/i;
const ASKS = /\?\s*$/, LESS = /\b(?:shall|should|may|can) I\b[^.]*\?\s*$|\b(?:do you want me|would you like|is it (?:ok|enough|fine))\b[^.]*\?\s*$|\binstead\?\s*$/i; // "shall I play one game for the best score instead?" makes the goal smaller, it asks for nothing that is needed
const MOST = 40, BETWEEN = 3; // times it is sent back in a long job, and what must have been tried since the last time

// "It's started again and the first target is up. If you want me to play this round too, just say" (27 Dec 2026): asked to start a game again,
// Jarvis pressed Start and offered to do the rest. Starting a game for somebody who is not at the Mac means playing it. Sent back once.
const OFFERS = /\b(?:if you(?:'d| would)? (?:want|like) me to|do you want me to|want me to|would you like me to|shall I|should I)\b[^.?!]{0,60}\b(?:play|do|go on|carry on|continue|finish|hit|start|keep going)\b/i;
const HANDS_OVER = /\b(?:only|just) (?:start|open|show|load|set up)\b|\b(?:for me|so (?:that )?I can|I(?:'ll| will| want to|'d like to)) (?:to )?(?:play|do|try)\b|\bmy(?:self| turn)\b/i;

const BEGIN = /\b(?:start|restart|begin|do|run|play|try|again|once more|one more|another)\b/i;
/** "The memory game has started again." says no result: no figure, nothing won, lost or finished. */
const RESULT = /\d|\b(?:won|lost|win|lose|beat(?:en)?|finish\w*|complet\w*|solved|passed|to the end|all (?:the )?(?:levels|rounds|targets)|over)\b/i, ONLY_BEGUN = /\b(?:start(?:ed|ing)|running|begun|ready|open(?:ed)?|first (?:target|round|level|number|question|card))\b/i;
const playsIt = (words) => SAID_PLAY.test(words) && BEGIN.test(words) && !HANDS_OVER.test(words);
/** Said along with the request, so that it is played at once instead of after a second look. */
export const playNote = (text) => (playsIt(String(text ?? "")) ? "[Game: the user does not play it themselves. To start, restart or do a game or a test, also \"again\", means that you play it to its end, then say the result shown.]" : "");

export class GoesOn {
  constructor() { this.sent = 0; this.tried = 0; this.offered = false; }

  /** The same for a "done" that only offers what was asked for, or only began it. */
  offers(answer, { said = [] } = {}) {
    const words = said.join(" \n ");
    const a = String(answer ?? ""), half = OFFERS.test(a) || (ONLY_BEGUN.test(a) && !RESULT.test(a)) || /\bhaven't (?:hit|played|answered|pressed|done)\b/i.test(a);
    if (this.offered || !this.tried || !half || !playsIt(words)) return null;
    this.offered = true;
    return "Not shown to the user: they have already asked for it. To start or do a game or a test, also again, means playing it to its end for them. Do that now, check the result on the page, and answer with it.";
  }

  /** One more call of a tool that did or looked at something. */
  tool(name) { if (name !== "reply" && name !== "say") this.tried += 1; }

  /** What to send back instead of showing "not done", or null when it may end. */
  against(answer, { said = [], refused = false } = {}) {
    const text = String(answer ?? ""), lasts = LASTS.test(said.join(" \n "));
    if (refused || !this.tried || (THEIRS.test(text) && !(lasts && LESS.test(text))) || (ASKS.test(text) && !(lasts && LESS.test(text))) || this.sent >= (lasts ? MOST : 1) || (this.sent && this.tried < BETWEEN)) return null;
    this.sent += 1;
    this.tried = 0;
    return lasts
      ? "Not shown to the user: they asked you to go on until it is reached, and nothing you wrote is something only they can do. The goal stays as they said it: do not make it smaller and do not ask whether to. That one try fails is expected. Go on now. Stuck at this place: leave it and begin a new one, look at it another way, or come back to it later. Do not report in between."
      : "Not shown to the user yet: it is not done, and nothing you wrote is something only they can do. Try one more way that you have not tried, now, and check it. If that does not work either, reply with done: false, say in plain words what is missing and leave nothing half open.";
  }
}
