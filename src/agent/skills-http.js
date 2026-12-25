// Settings > Skills: GET /skills (every skill, without its text) and GET /skills/<id> (one with it), skill-index.js.
import { listSkills, readSkill } from "./skill-index.js";
import { playbookDir } from "./playbooks.js";

const send = (res, code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };

export function skillsRoute(req, res, url, dir = playbookDir(), builtinDir) {
  if (req.method !== "GET") return send(res, 405, { error: "method_not_allowed" });
  if (url.pathname === "/skills") return send(res, 200, listSkills(dir, builtinDir));
  const skill = readSkill(decodeURIComponent(url.pathname.slice("/skills/".length)), dir, builtinDir);
  return skill ? send(res, 200, skill) : send(res, 404, { error: "not_found", message: "No such skill." });
}
