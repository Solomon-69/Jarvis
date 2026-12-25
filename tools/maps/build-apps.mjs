// The maps this Mac has learned -> src/maps/apps.json, so a new install knows them from the first day:
//   node tools/maps/build-apps.mjs [state dir]
// Only Apple's and widely used apps' menus and labels; anything a map should not hold was left out as it was learned (src/maps/apps.js).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const dir = join(process.argv[2] ?? join(homedir(), ".local/state/jarvis"), "maps/apps"), out = {};
for (const f of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
  const m = JSON.parse(readFileSync(join(dir, f), "utf8"));
  if (m.menus?.length > 3) out[m.id ?? f.slice(0, -5)] = m;
}
writeFileSync(new URL("../../src/maps/apps.json", import.meta.url), `{\n${Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}\n`);
const v = Object.values(out);
console.log(`${v.length} apps, ${v.reduce((n, m) => n + m.menus.length, 0)} menu commands, ${v.reduce((n, m) => n + (m.controls?.length ?? 0), 0)} controls`);
