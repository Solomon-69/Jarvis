// The channel's side of reading an act along while the agent still writes it (fast/feed.js).
import { Feed, StepReader } from "../fast/feed.js";

/** A reader for the task at work, or null when that one has to wait for the whole call. */
export function readAlong(channel) {
  const run = channel.runs.active, view = channel.attached()?.view, feed = new Feed();
  if (typeof run?.begin !== "function" || !view || channel.standby.unseen({}, run.id) || !run.begin(feed, view)) return null;
  return new StepReader({ onApp: (name) => feed.app(name), onStep: (step) => feed.add(step), onEnd: (args) => { if (!feed.matches(args)) feed.lost(); } });
}
