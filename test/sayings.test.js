import { test } from "node:test";
import assert from "node:assert/strict";
import { accountNote, meaningOf, wishOf } from "../src/agent/sayings.js";
import { senseOf } from "../src/agent/sayings-sense.js";
import { instantPlan } from "../src/agent/instant.js";

const find = (n) => (/^(?:Notes|Safari|Mail|Calendar|Photos|System Settings|Music)$/i.test(n) ? n : null);
const first = (t) => instantPlan(t, { find, os: "darwin" })?.rounds?.[0]?.[0] ?? null;

test("a wish under other words is the same wish", () => {
  assert.equal(wishOf("Hey Jarvis, could you please open my downloads for me?"), "open my downloads");
  for (const t of ["It's too loud", "my ears hurt, make it quieter", "can u lower the sound pls", "bring the volume down please, the kids are sleeping"]) assert.equal(first(t)?.args.volume, "down", t);
  for (const t of ["Get rid of this tab", "I'm done with this tab"]) assert.equal(first(t)?.args.action, "close_tab", t);
  for (const t of ["Show me my downloads", "open the folder with everything I downloaded"]) assert.equal(first(t)?.args.path, "~/Downloads", t);
});

test("a site in a browser goes to its address at once, never to a file or a search", () => {
  assert.deepEqual(first("Open GeoGuessr in Safari")?.args, { app: "Safari", url: "https://www.geoguessr.com" });
  assert.deepEqual(first("open YouTube in Safari")?.args, { app: "Safari", url: "https://www.youtube.com" });
});

test("what asks for more, or for something else, goes to the AI whole", () => {
  for (const t of ["It's too loud in this restaurant, find me a quieter one", "Turn the volume down in ten minutes", "Make the heading bigger", "Open Community World in GeoGuessr and play it in Safari",
    "The music is too loud in this video, cut that part out", "Make this bigger", "Don't close this tab", "Next one"]) assert.equal(first(t), null, t);
  assert.equal(senseOf("turn the volume up, turn the brightness down"), null);
  assert.equal(meaningOf("open my school Gmail"), null);
});

test("another mail account is an account, never words to search for", () => {
  assert.match(accountNote("Open my school Gmail"), /ends in that of a school/);
  assert.match(accountNote("open the inbox for work"), /for work/);
  assert.equal(accountNote("write a mail to the school"), "");
  for (const t of ["find the email from work about my salary and reply", "send a second email to Tom", "summarise the mail from school about the trip", "delete the other emails"]) assert.equal(accountNote(t), "", t);
  assert.match(accountNote("Open my school Gmail and read the newest mail"), /what else they asked/);
});

test("a complaint about no sound does not mute, and an update of a text reloads nothing", async () => {
  const { senseOf } = await import("../src/agent/sayings-sense.js"), { meaningOf } = await import("../src/agent/sayings.js");
  for (const s of ["no sound", "there is no sound", "I have no sound", "update it"]) for (const f of [senseOf, meaningOf]) assert.ok(!/mute|reload/.test(JSON.stringify(f(s) ?? "")), s);
});
