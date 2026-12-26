// People talking near the Mac while Jarvis still listens for the next request. Nobody said its name, yet pieces of their talk sound like
// requests: "clicks on the …" pressed something, "find your …" began a search (26 Dec 2026, a spoken test with others in the room). After
// one sentence that was not for Jarvis nothing that sends, deletes or buys is taken without the name; after two the listening ends.
import { WEIGHTY } from "./live/weighty.js";
import { isFiller } from "./intent.js";

const WINDOW_MS = 20_000, ENDS_AT = 2;
const ANSWER = /^\W*(?:yes|yeah|yep|no|nope|ok(?:ay)?|sure|thanks?|thank you|great|good|nice|perfect|cool|right|oui|non|merci|si|vale|gracias)\b/i; // said to Jarvis, asks for nothing

export class RoomTalk {
  constructor({ now = Date.now } = {}) { this.now = now; this.at = []; this.named = true; }

  /** The name was said: these words are for Jarvis, whatever was heard before. */
  called() { this.at = []; this.named = true; }

  /** Words taken without the name. When the agent then finds no request in them (its answer "nothing"), they were talk as well. */
  taken() { this.named = false; }
  heldNothing() { if (!this.named) this.at = [...this.lately(), this.now()]; }

  /** Words nobody meant for Jarvis. */
  overheard(text) {
    const said = String(text ?? "").trim();
    if (said && !isFiller(said) && !ANSWER.test(said)) this.at = [...this.lately(), this.now()];
  }

  lately() { return this.at.filter((t) => this.now() - t < WINDOW_MS); }
  get some() { return this.lately().length > 0; }
  get over() { return this.lately().length >= ENDS_AT; }

  /** Are these words, said without the name, left out because others are talking? */
  leavesOut(text) { return this.over || (this.some && WEIGHTY.test(String(text ?? ""))); }
}
