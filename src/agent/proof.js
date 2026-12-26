// Jarvis never says "done" about something the screen does not show. The last step of a task leaves a doubt when it failed, when the helper
// read back that nothing happened (a text box that still holds its words), or when nothing on the screen moved. While there is a doubt, an
// answer that claims success is held back once, with what was really seen; said again without proof, it goes out as "Not done". A task whose
// steps were all confirmed pays nothing for this: no look, no wait.
const ACTIONS = /^(?:act|act_together|open_app|mac|files|web|calendar|reminders|notes|mail|music|settings|own)$/;

export class Proof {
  constructor() { this.doubt = null; }

  /** After a plan of steps (fast/plan.js): `seen` is the screen text then. */
  steps({ ok, unsure, app, line, hard = !ok, seen = "" }) {
    this.doubt = ok && !unsure ? null : { app, line, hard, seen, looked: false, asked: this.doubt?.asked ?? false };
  }

  /** Any other tool that did something settles it; a look counts as one only when it shows another screen. */
  tool(name, result, seen = "") {
    if (!this.doubt || result?.isError) return;
    if (name === "observe") {
      this.doubt.looked = true;
      if (seen && this.doubt.seen && seen !== this.doubt.seen) this.doubt = null;
    } else if (name !== "act" && ACTIONS.test(name)) this.doubt = null;
  }

  /** What stands against the claim: null (nothing), { ask } to send back to the agent, or { not } to end the task as not done. */
  against(claimsDone) {
    const d = this.doubt;
    if (!d || !claimsDone || (!d.hard && d.looked)) return null;
    if (d.asked) return d.hard ? { not: d.line } : null;
    d.asked = true;
    return { ask: `Not shown to the user: the screen does not show that it worked. ${d.line}${d.app ? ` (in ${d.app})` : ""} Do it another way now and check it, or reply with done: false and say what is not done.` };
  }
}

/** The one line of a plan's result that tells what went wrong. */
export const doubtLine = (said, head) => (said.find((l) => / failed: | did nothing: | only partly done: /.test(l)) ?? said.at(-1) ?? head).slice(0, 400);
