import assert from "node:assert/strict";
import { test } from "node:test";
import { enterGuard, isGuarded, leaveGuard, type RecordAt, registerRecord } from "../src/guard.ts";

const at: RecordAt = { configDir: "/repo", project: "dark-nb", where: "/about" };

test("a test is guarded from enterGuard until leaveGuard, and no other test is", () => {
  enterGuard("t1");
  assert.equal(isGuarded("t1"), true);
  assert.equal(isGuarded("t2"), false);
  leaveGuard("t1");
  assert.equal(isGuarded("t1"), false);
});

test("a record registered inside the guard comes back once from leaveGuard", () => {
  enterGuard("t1");
  registerRecord("t1", at);
  assert.deepEqual(leaveGuard("t1"), at);
  assert.equal(leaveGuard("t1"), undefined);
});

test("a record registered outside the guard, or by another test, is not kept", () => {
  registerRecord("t0", at);
  enterGuard("t1");
  registerRecord("t2", at);
  assert.equal(leaveGuard("t1"), undefined);
  assert.equal(leaveGuard("t2"), undefined);
});
