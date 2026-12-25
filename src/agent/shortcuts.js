// Shortcut checking, undo stack, and request-response app handoff (names and parsing: shortcut-keys.js) for
// change_settings (src/agent/appsettings.js). Supports Simplified Chinese, Traditional Chinese,
// and English key names on both macOS and Windows.
import { randomUUID } from "node:crypto";
import { platform } from "../platform/index.js";
import { suggestShortcut, voiceKeyLabel, parseVoiceKey, parseChord } from "./shortcut-keys.js";

export const SHORTCUT_ARGS = ["launcher_shortcut", "stop_shortcut", "voice_key", "shortcuts_action"];
export const hasShortcutArgs = (a) => !!a && SHORTCUT_ARGS.some((k) => a[k] !== undefined && a[k] !== null);

// --- Request-response bridge & undo stack ---
let servicePort = Number(process.env.OPENSKYDIVE_PORT) || 18950;
const pending = new Map();
let lastUndo = null; // { os, previous: { launcher, stop, voiceKey } }

export const setShortcutPort = (port) => { if (Number(port) > 0) servicePort = Number(port); };
export const hasShortcutUndo = () => lastUndo !== null;
export const resetShortcutState = () => { lastUndo = null; for (const p of pending.values()) clearTimeout(p.timer); pending.clear(); };

export function resolveShortcutReply(body) {
  const id = String(body?.reqId ?? "");
  const entry = pending.get(id);
  if (!entry) return false;
  pending.delete(id);
  clearTimeout(entry.timer);
  entry.resolve(body);
  return true;
}

const SHORTCUT_WORDS = /快捷键|快速鍵|热键|熱鍵|语音键|語音鍵|语音输入键|語音輸入鍵|命令条|命令條|命令栏|命令欄|命令列|停止键|停止鍵|停止任务|停止任務|改键|改鍵|按键|按鍵|\b(shortcuts?|hotkeys?|keybinds?|voice\s*key|command\s*bar\s*(key|shortcut)|launcher\s*(key|shortcut)|stop\s*(key|shortcut))\b/i;
const UNDO_WORDS = /改回去|改回来|改回來|换回去|換回去|换回来|換回來|撤销|撤銷|撤回|还原|還原|恢复|恢復|\b(undo|revert|change\s+it\s+back|switch\s+back|restore)\b/i;
const BARE_UNDO = /^\s*(改回去|改回来|改回來|换回去|換回去|换回来|換回來|撤销|撤銷|撤回|还原|還原|undo|revert|change\s+it\s+back|switch\s+back)[\s。！!.?？]*$/i;
const EXTERNAL_TARGET = /系统设置|系統設定|system\s+settings|文件|檔案|\bfiles?\b|删掉|刪掉|删除|刪除|\bdelet(e|ed)\b|上一步|last\s+step|previous\s+step|浏览器|瀏覽器|\bbrowser\b|记事本|notepad|\b(word|excel|safari|chrome|edge|finder|notes|calculator)\b|重复|重複|\brepeat\b/i;

/** True only when the user's own command-bar words asked to change, inspect, reset, or undo shortcuts. */
export const wantsShortcutChange = (messages) => messages.some((m) =>
  m.role === "user" && typeof m.content === "string" && (SHORTCUT_WORDS.test(m.content) || (hasShortcutUndo() && BARE_UNDO.test(m.content))));

/** Strict gate for skipping macOS Screen Recording check: only a direct Jarvis shortcut request with no external app/file/OS target. */
export function isDirectShortcutOnly(instruction) {
  const s = String(instruction ?? "").trim();
  if (!s || EXTERNAL_TARGET.test(s)) return false;
  if (hasShortcutUndo() && BARE_UNDO.test(s)) return true;
  return /快捷键|快速鍵|热键|熱鍵|语音键|語音鍵|语音输入键|語音輸入鍵|命令条|命令條|命令栏|命令欄|命令列|停止键|停止鍵|改键|改鍵|\b(shortcuts?|hotkeys?|keybinds?|voice\s*key|launcher\s*(key|shortcut)|stop\s*(key|shortcut))\b/i.test(s);
}

export function validateShortcutArgs(a = {}, os = platform.name) {
  const action = a.shortcuts_action != null ? String(a.shortcuts_action).trim().toLowerCase() : null;
  if (action && !["reset", "undo", "current"].includes(action)) {
    return { error: "shortcuts_action must be one of reset, undo, current" };
  }
  if (action === "undo") {
    if (!lastUndo) return { error: "There is no recent shortcut change to undo." };
    return { action: "undo", query: { launcherHotkey: lastUndo.previous.launcher, stopHotkey: lastUndo.previous.stop, voiceKey: lastUndo.previous.voiceKey, shortcutAction: "undo" } };
  }
  if (action === "reset" || action === "current") {
    return { action, query: { shortcutAction: action } };
  }
  const query = {};
  const parsed = {};
  if (a.launcher_shortcut !== undefined && a.launcher_shortcut !== null) {
    const r = parseChord(a.launcher_shortcut, os, "launcher");
    if (r.error) return r;
    query.launcherHotkey = r.chord;
    parsed.launcher = r.chord;
  }
  if (a.stop_shortcut !== undefined && a.stop_shortcut !== null) {
    const r = parseChord(a.stop_shortcut, os, "stop");
    if (r.error) return r;
    query.stopHotkey = r.chord;
    parsed.stop = r.chord;
  }
  if (parsed.launcher && parsed.stop && parsed.launcher.toLowerCase() === parsed.stop.toLowerCase()) {
    return { error: `Launcher and stop shortcuts cannot use the same key (${parsed.launcher}). Suggestion: keep stop as ${suggestShortcut("stop", os, [parsed.launcher])}.` };
  }
  if (a.voice_key !== undefined && a.voice_key !== null) {
    const r = parseVoiceKey(a.voice_key, os);
    if (r.error) return r;
    query.voiceKey = r.code;
    parsed.voiceKey = r.code;
  }
  return { action: "set", query, parsed };
}

export async function applyShortcuts(args, { os = platform.name, open = platform.openAppLink, port = servicePort, timeoutMs = 3500 } = {}) {
  const v = validateShortcutArgs(args, os);
  if (v.error) return `error: ${v.error}`;
  const reqId = randomUUID();
  const params = new URLSearchParams({ ...v.query, reqId, port: String(port) });
  const link = `jarvis://set?${params}`;
  const replyPromise = new Promise((resolve) => {
    const timer = setTimeout(() => { pending.delete(reqId); resolve({ timeout: true }); }, timeoutMs);
    timer.unref?.();
    pending.set(reqId, { resolve, timer });
  });
  try {
    await open(link);
  } catch (e) {
    const entry = pending.get(reqId);
    if (entry) { clearTimeout(entry.timer); pending.delete(reqId); }
    return `error: ${e.message}`;
  }
  const reply = await replyPromise;
  if (reply?.timeout) return "error: Jarvis app did not confirm the shortcut change; make sure Jarvis is running.";
  if (!reply?.ok) {
    const sug = reply?.suggestion ? ` Suggestion: ${reply.suggestion}.` : "";
    return `error: ${reply?.reason || "shortcut change was refused"}.${sug}`;
  }
  if (v.action === "current") {
    const c = reply.current ?? {};
    return `ok: current shortcuts — launcher: ${c.launcher}, stop: ${c.stop}, voice key: ${voiceKeyLabel(c.voiceKey, os)}`;
  }
  if (reply.previous) lastUndo = { os, previous: reply.previous };
  const c = reply.current ?? {};
  if (v.action === "undo") {
    return `ok: shortcuts restored (launcher: ${c.launcher}, stop: ${c.stop}, voice key: ${voiceKeyLabel(c.voiceKey, os)}); confirm in one short sentence`;
  }
  if (v.action === "reset") {
    return `ok: shortcuts restored to defaults (launcher: ${c.launcher}, stop: ${c.stop}, voice key: ${voiceKeyLabel(c.voiceKey, os)}); confirm in one short sentence`;
  }
  const changed = [];
  if (v.parsed?.launcher) changed.push(`open command bar: ${c.launcher ?? v.parsed.launcher}`);
  if (v.parsed?.stop) changed.push(`stop task: ${c.stop ?? v.parsed.stop}`);
  if (v.parsed?.voiceKey) changed.push(`voice key: ${voiceKeyLabel(c.voiceKey ?? v.parsed.voiceKey, os)}`);
  return `ok: shortcut updated (${changed.join(", ")}); confirm the new shortcut in one short sentence`;
}
