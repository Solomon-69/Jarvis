// What "it", "that file" and "the copy" mean: the last thing a direct command made or worked on. Kept in memory only, for ten minutes.
const KEEP_MS = 600_000;
let now = {}, at = 0;

/** @param {{file?: string, copy?: string, binned?: {from: string, to: string}, note?: string, event?: object, reminder?: string, app?: string}} what */
export function setSubject(what, t = Date.now()) { now = { ...(t - at < KEEP_MS ? now : {}), ...(what.file && { it: what.file }), ...what }; at = t; }
export const subject = (kind, t = Date.now()) => (t - at < KEEP_MS ? now[kind] ?? null : null);
export const forgetSubject = () => { now = {}; at = 0; };
