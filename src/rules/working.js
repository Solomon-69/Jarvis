// The apps Jarvis worked in a moment ago. An app that asks macOS for something then, asks because of the task.
const RECENT_MS = 60_000;
const at = new Map(); // bundle id -> when

export const worksIn = (app, now = Date.now()) => { if (app) at.set(String(app).toLowerCase(), now); };
export const isWorkingIn = (app, now = Date.now()) => now - (at.get(String(app).toLowerCase()) ?? -Infinity) < RECENT_MS;
export const isBusy = (now = Date.now()) => [...at.values()].some((t) => now - t < RECENT_MS);
