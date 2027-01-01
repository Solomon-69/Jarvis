import { test } from "node:test";
import assert from "node:assert/strict";
import { weatherOf } from "../src/agent/look-up/weather.js";

test("the weather here is no village called Hères", async () => {
  const get = async () => { throw new Error("nothing may be asked"); };
  for (const n of ["here", "my location", "right here", "outside"]) assert.match(await weatherOf([n], ["weather right now"], { get }), /My Location/, n);
  assert.equal(await weatherOf(["Porto"], ["weather"], { get }), null);
});
