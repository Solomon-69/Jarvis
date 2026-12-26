// What the user asked Jarvis to remember, also written into the memory of the agents on this Mac that keep one in a file: Claude Code (a
// rules file of Jarvis's own), Codex and Gemini (a marked part of their file; the rest of it is never touched). Agents without such a file
// (ChatGPT and Gemini by key, local models) get the lines with every task instead (remember.js rememberedNote).
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const START = "<!-- Jarvis remembers: start -->", END = "<!-- Jarvis remembers: end -->";
const text = (lines) => `# What the user asked Jarvis to remember\n\nThe user said these to Jarvis. Keep to them whenever you work this Mac for them.\n\n${lines.map((l) => `- ${l}`).join("\n")}\n`;
const save = (file, body) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(`${file}.jarvis`, body, { mode: 0o600 }); renameSync(`${file}.jarvis`, file); };

export const AGENT_FILES = (home) => [
  { name: "Claude", needs: join(home, ".claude"), file: join(home, ".claude", "rules", "jarvis-remembers.md"), own: true },
  { name: "ChatGPT (Codex)", needs: join(home, ".codex"), file: join(home, ".codex", "AGENTS.md") },
  { name: "Gemini", needs: join(home, ".gemini"), file: join(home, ".gemini", "GEMINI.md") },
];

/** Writes the lines everywhere; returns the names of the agents that have them now. */
export function tellAgents(lines, { home = process.env.NODE_TEST_CONTEXT ? null : homedir(), log } = {}) {
  if (!home) return [];
  return AGENT_FILES(home).filter((a) => existsSync(a.needs)).filter((a) => {
    try {
      if (a.own) { if (lines.length) save(a.file, text(lines)); else rmSync(a.file, { force: true }); return true; }
      const was = existsSync(a.file) ? readFileSync(a.file, "utf8") : "", i = was.indexOf(START), j = was.indexOf(END);
      const rest = i >= 0 && j > i ? (was.slice(0, i) + was.slice(j + END.length)).replace(/\n{3,}/g, "\n\n").trim() : was.trim();
      const next = [rest, lines.length ? `${START}\n${text(lines)}${END}` : ""].filter(Boolean).join("\n\n");
      if (next || was) save(a.file, next ? `${next}\n` : "");
      return true;
    } catch (e) { log?.(`memory of ${a.name}: ${e.message}`); return false; }
  }).map((a) => a.name);
}
