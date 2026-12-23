import assert from "node:assert/strict";
import { test } from "node:test";
import {
  enterGuard,
  guardError,
  isGuarded,
  leaveGuard,
  type RecordAt,
  registerRecord,
} from "../src/guard.ts";

const at: RecordAt = { configDir: "/repo", project: "dark-nb", where: "/about", repeat: 0 };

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

test("a second record in one guarded test throws, naming both routes and the one-line suite", () => {
  enterGuard("t1");
  registerRecord("t1", at);
  assert.throws(
    () => registerRecord("t1", { ...at, where: "/en/about" }),
    (error: Error) =>
      /one test ran \/about and then \/en\/about/.test(error.message) &&
      error.message.includes("defineSuite((title, body) => test(title, body));") &&
      !error.message.includes("\n"),
  );
  assert.match(guardError("t1") ?? "", /one test ran \/about and then \/en\/about/);
  // A third route throws too, and the first error is the one kept.
  assert.throws(() => registerRecord("t1", { ...at, where: "/en/" }), /and then \/en\/about/);
  assert.match(guardError("t1") ?? "", /one test ran \/about and then \/en\/about\./);
  assert.deepEqual(leaveGuard("t1"), at);
  assert.equal(guardError("t1"), undefined);
});

test("a new attempt of the same test starts with no record, so a retry never trips the guard", () => {
  enterGuard("t1");
  registerRecord("t1", at);
  enterGuard("t1");
  registerRecord("t1", at);
  assert.equal(guardError("t1"), undefined);
  assert.deepEqual(leaveGuard("t1"), at);
});
