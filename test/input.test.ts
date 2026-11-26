import assert from "node:assert/strict";
import { test } from "node:test";
import { toAction } from "../src/input.ts";

test("the wheel turns, both buttons refresh on a short press, Back quits", () => {
  assert.deepEqual(toAction({ key: "encoder", action: "clockwise", delta: 1 }), { type: "wheel", step: 1 });
  assert.deepEqual(toAction({ key: "encoder", action: "counterclockwise", delta: -1 }), { type: "wheel", step: -1 });
  assert.deepEqual(toAction({ key: "start", action: "short" }), { type: "refresh" });
  assert.deepEqual(toAction({ key: "ok", action: "short" }), { type: "refresh" });
  assert.deepEqual(toAction({ key: "back", action: "short" }), { type: "back" });
  for (const action of ["press", "release", "long", "repeat"] as const) {
    assert.equal(toAction({ key: "start", action }), null);
  }
});
