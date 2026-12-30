// Brings a tab of Safari that is open already to the front, told by a part of its address. A second tab with the same game is no use: PolyTrack then
// only says "You already have another instance of PolyTrack open" (30 Dec 2026). Closes nothing, opens nothing.
import { applescript } from "../../osa/pool.js";

const LOOK_MS = 4000;
/** True when such a tab was there and stands in front now. */
export async function showOpenTab(part, { script = applescript } = {}) {
  const p = String(part).replace(/["\\]/g, "\\$&");
  try {
    return /true/.test(String(await script(`tell application "System Events" to set isOn to exists process "Safari"
if not isOn then return false
tell application "Safari"
if (count of windows) is 0 then return false
set found to (tabs of front window whose URL contains "${p}")
if (count of found) is 0 then return false
set current tab of front window to item 1 of found
return true
end tell`, { timeout: LOOK_MS })));
  } catch { return false; }
}
