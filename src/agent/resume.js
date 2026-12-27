// A task outlives the session that works on it: when that session is lost or has stopped, the next one is told the goal, every change the
// user made and what was done, and goes on from there. Before 26 Dec 2026 the new session was told nothing: Jarvis stood still for up to
// three minutes and then gave up.
import { record } from "./aside.js";

export const LOOK_MS = 20_000; // a task without a sign of life for this long is looked at (delegate.js)
const TRIES = 3, END_MS = 10_000, LONG_MS = 180_000;
const GO_ON = "The session that worked on this was lost in the middle of it. You take over: go on from where it stands now, to the end. What is done stays done: look at the screen before you do anything a second time.";

/** What the lost session had begun comes to its end first: else the next one would do it beside it, and not know of it. */
async function underWay(run) {
  if (!run.ctls?.size || run.live) return; // what is still being written: cutOff ends it
  const end = Promise.resolve(run.atWork).catch(() => {});
  await Promise.race([end, new Promise((ok) => setTimeout(ok, END_MS).unref())]);
  if (run.ctls.size && !run.result) { run.halt("the session was lost"); await end; }
}

/** Hands the running task to the session that is there now. False when it was tried often enough without a step in between. */
export async function resume(channel, run, why) {
  await underWay(run);
  if (run.result) return true;
  const steps = (run.did ?? []).reduce((n, d) => n + d.steps.length, 0);
  run.tries = run.triedAt === steps ? (run.tries ?? 0) + 1 : 1; // a step since the last time: it counts from the beginning
  run.triedAt = steps;
  if (run.tries > TRIES) return false;
  const cut = await channel.cutOff(true);
  run.takeInbox(); // they are among the words of the record
  const told = run.told ?? [];
  const newest = told.length > 1 ? `\nWhat the user said last counts: “${told.at(-1)}”. Where it asks for something else, what was asked before it is over: do not go back to it.` : "";
  run.again = `\n\n${GO_ON}${newest}\n${record(run, { steps: 40 })}${cut ? `\n${cut}` : ""}`;
  channel.rt.log?.(`channel: the task goes on in ${why} (${steps} steps done, try ${run.tries})`);
  run.arm();
  return channel.sendTask(run, false);
}

/** Called when nothing came from the agent for a while. True: the task is taken care of. */
export async function lookAfter(channel, run, quietMs) {
  const b = channel.attached();
  if (!b?.alive) return quietMs < LONG_MS; // an agent that shows no signs of life in between gets the long wait
  if (b.alive()) return true;
  return resume(channel, run, "the same session, which had stopped");
}
