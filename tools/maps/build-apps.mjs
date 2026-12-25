// The maps this Mac has learned -> src/maps/apps.json, so a new install knows them from the first day:
//   node tools/maps/build-apps.mjs [state dir]
// Only Apple's and widely used apps' menus and labels; anything a map should not hold was left out as it was learned (src/maps/apps.js).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir, hostname, userInfo } from "node:os";
import { join } from "node:path";

const names = [execFileSync("/usr/bin/id", ["-F"], { encoding: "utf8" }), userInfo().username, hostname().split(".")[0], process.env.PRIVATE_WORDS ?? ""]
  .join(" ").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3 && !/^(?:macbook|local|mini|studio)$/i.test(w)).map((w) => w.toLowerCase());
const FILLED = /New Calendar > |(?:Camera|Microphone|Speaker) > |iPhone|iPad|button Play, |Open Recent > |Recent Items > /i;
const personal = (t) => FILLED.test(t) || names.some((w) => t.toLowerCase().includes(w));

const dir = join(process.argv[2] ?? join(homedir(), ".local/state/jarvis"), "maps/apps"), out = {};
for (const f of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
  const m = JSON.parse(readFileSync(join(dir, f), "utf8"));
  // Nothing of the person goes into the app: their names, their devices, and the menus and buttons an app fills with their own things.
  m.menus = m.menus?.filter((x) => !personal(JSON.stringify(x)));
  if (m.controls) m.controls = m.controls.filter((x) => !personal(JSON.stringify(x)));
  if (m.menus?.length > 3) out[m.id ?? f.slice(0, -5)] = m;
}
writeFileSync(new URL("../../src/maps/apps.json", import.meta.url), `{\n${Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}\n`);
const v = Object.values(out);
console.log(`${v.length} apps, ${v.reduce((n, m) => n + m.menus.length, 0)} menu commands, ${v.reduce((n, m) => n + (m.controls?.length ?? 0), 0)} controls`);
