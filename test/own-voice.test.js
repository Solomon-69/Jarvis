// Jarvis's own voice from the loudspeaker, heard as something else (voicecmd.js overItsVoice).
import test from "node:test";
import assert from "node:assert/strict";
import { overItsVoice, preVerdict } from "../src/agent/voicecmd.js";

test("its own voice, heard wrong, is no request", () => {
  for (const t of ["On it.", "On it. Says okay.", "notice is"]) assert.equal(overItsVoice(t, ["Notes is open"]), true, t);
  assert.equal(preVerdict("on it. says okay.", { spoken: ["Notes is open"], over: true }).by, "echo");
  assert.equal(preVerdict("on it. says okay.", { spoken: ["Notes is open"] }), null);
});
test("what a person says over it still counts", () => {
  for (const t of ["open Safari", "stop", "no", "Hey Jarvis", "wait", "search for lemon cake"]) assert.equal(overItsVoice(t, ["Notes is open"]), false, t);
  assert.equal(overItsVoice("the blue one", ["Which one do you want?"]), false);
});
