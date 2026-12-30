// A shortcut is a letter, not a place: on a French keyboard the key at the English A types Q, so cmd+a sent by its English place quits the app, and the
// key at the English Z closes the window (30 Dec 2026). Which key types which character now, as macOS says; read anew each time, people switch.
import { jxa } from "../osa/pool.js";

/** Prints {plain, command}: character to [key code, shift]. argv: "now", or the end of a layout's id (for tests: nothing is switched). */
export const LAYOUT_JXA = `ObjC.import('Carbon'); ObjC.import('Foundation');
function run(argv) {
  ObjC.bindFunction('TISCopyCurrentKeyboardLayoutInputSource', ['id', []]);
  ObjC.bindFunction('TISCreateInputSourceList', ['id', ['id', 'bool']]);
  ObjC.bindFunction('TISGetInputSourceProperty', ['id', ['id', 'id']]);
  ObjC.bindFunction('LMGetKbdType', ['unsigned char', []]);
  ObjC.bindFunction('UCKeyTranslate', ['int', ['void *', 'unsigned short', 'unsigned short', 'unsigned int', 'unsigned int', 'unsigned int', 'void *', 'unsigned long', 'void *', 'void *']]);
  // This script lives in a process that stays (osa/pool.js) and hears nothing of a switch: the setting is read afresh, and that layout looked up by its name.
  ObjC.bindFunction('CFPreferencesAppSynchronize', ['bool', ['id']]); ObjC.bindFunction('CFPreferencesCopyAppValue', ['id', ['id', 'id']]);
  $.CFPreferencesAppSynchronize($('com.apple.HIToolbox'));
  const set = ObjC.unwrap($.CFPreferencesCopyAppValue($('AppleCurrentKeyboardLayoutInputSourceID'), $('com.apple.HIToolbox'))), want = !argv[0] || argv[0] === 'now' ? set : 'com.apple.keylayout.' + argv[0];
  let source = null;
  const all = $.TISCreateInputSourceList($(), true);
  for (let i = 0; want && i < all.count; i++) { const s = all.objectAtIndex(i); if (ObjC.unwrap($.TISGetInputSourceProperty(s, $('TISPropertyInputSourceID'))) === want) source = s; }
  if (!source && (!argv[0] || argv[0] === 'now')) source = $.TISCopyCurrentKeyboardLayoutInputSource();
  if (!source) return 'null';
  const d = $.TISGetInputSourceProperty(source, $('TISPropertyUnicodeKeyLayoutData'));
  if (d.isNil()) return 'null';
  const out = { plain: {}, command: {} }, dead = $.NSMutableData.dataWithLength(4), n = $.NSMutableData.dataWithLength(8), chars = $.NSMutableData.dataWithLength(8);
  for (const [name, cmd] of [['plain', 0], ['command', 1]]) for (const shift of [0, 2]) for (let code = 0; code <= 50; code++) {
    if (code === 36 || code === 48 || code === 49) continue;
    dead.resetBytesInRange($.NSMakeRange(0, 4)); n.resetBytesInRange($.NSMakeRange(0, 8));
    if ($.UCKeyTranslate(d.bytes, code, 0, cmd | shift, $.LMGetKbdType(), 1, dead.mutableBytes, 4, n.mutableBytes, chars.mutableBytes) !== 0) continue;
    const one = ObjC.unwrap(n.base64EncodedStringWithOptions(0)).startsWith('AQAAAA'), t = ObjC.unwrap($.NSString.alloc.initWithDataEncoding(chars.subdataWithRange($.NSMakeRange(0, 2)), $.NSUTF16LittleEndianStringEncoding));
    if (one && t && !(t in out[name])) out[name][t] = [code, shift ? 1 : 0];
  }
  return JSON.stringify(out);
}`;

/** The keyboard now, or null when macOS does not say. */
export async function readLayout(which = "now") {
  try { return JSON.parse(await jxa(LAYOUT_JXA, [which], { timeout: 6000 })); } catch { return null; }
}

/** [key code, shift] for a character; `command`: with cmd held. An error rather than a guess: a wrong key may quit the app. */
export function keyFor(ch, table, { command = false } = {}) {
  const t = table?.[command ? "command" : "plain"], here = t?.[ch] ?? (t?.[ch.toLowerCase()] && ch !== ch.toLowerCase() ? [t[ch.toLowerCase()][0], 1] : null);
  if (here) return here;
  throw new Error(table ? `the keyboard chosen on this Mac has no key for ${ch}; nothing was pressed` : `the keyboard layout could not be read, so ${ch} was not pressed`);
}
