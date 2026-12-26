import { test } from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine.js";
import { secureTarget, PasswordFieldError } from "../src/secrets/field.js";

const BASE = { ax: async () => "0 window Login", frame: async () => Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 0x11, 8, 3, 0x30, 1, 0xcc, 0, 0, 0]), hash: async () => "h", lastSize: () => ({ width: 460, height: 816 }) };

test("a password field is known from the helper's typetarget, or from the page when the helper cannot tell", async () => {
  assert.equal(await secureTarget({ typeTarget: async () => ({ found: true, secure: true }) }, "Notes"), true);
  assert.equal(await secureTarget({ typeTarget: async () => ({ found: true, secure: false }) }, "Notes"), false);
  assert.equal(await secureTarget({}, "Notes"), false, "no typeTarget and not a browser: not checked");
  const page = (v) => ({ async call() { return v; }, close() {} });
  assert.equal(await secureTarget({ typeTarget: async () => { throw new Error("unknown op"); } }, "Google Chrome", { open: async () => page(true) }), true);
  assert.equal(await secureTarget({}, "Microsoft Edge", { open: async () => page(false) }), false);
  assert.equal(await secureTarget({}, "Safari", { open: async () => assert.fail("Safari has no DevTools page") }), false);
});

test("typing into a password field is refused, nothing is typed, and the planner is told to leave it to the user", async () => {
  const typed = [];
  const x = { ...BASE, typeTarget: async () => ({ found: true, secure: true }), type: async (app, s) => { typed.push(s); } };
  const res = await new Engine(x, {}).plan({ app: "Notes", steps: [{ type: "my password" }] });
  assert.equal(res.ok, false);
  assert.match(JSON.stringify(res), /password field: .*Only the user can type it.*Never ask the user to tell you the password/);
  assert.deepEqual(typed, []);
  assert.equal(new PasswordFieldError("X").code, "password_field");
});


test("text is not typed while the number box it is meant for is closed", async () => {
  const { checkSecureTyping } = await import("../src/secrets/field.js");
  const x = (closed) => ({ typeTarget: async () => ({ found: true, closed }) });
  await assert.rejects(checkSecureTyping(x(true), "com.adobe.PremierePro.27"), /no box .* is open for typing/);
  await checkSecureTyping(x(false), "com.adobe.PremierePro.27");
});
