import assert from "node:assert/strict";
import { test } from "node:test";
import { POLL_MS, waitForPort } from "../scripts/port.ts";

// A fake clock: sleep moves it on, and the probe answers from a list.
function fake(answers: boolean[]) {
  let time = 0;
  const asked: number[] = [];
  const slept: number[] = [];
  return {
    asked,
    slept,
    taken: async (): Promise<boolean> => {
      asked.push(time);
      return answers.shift() ?? true;
    },
    now: (): number => time,
    sleep: async (ms: number): Promise<void> => {
      slept.push(ms);
      time += ms;
    },
  };
}

test("a free port is free at once, with no wait", async () => {
  const clock = fake([false]);
  assert.equal(await waitForPort(15_000, clock), true);
  assert.deepEqual(clock.asked, [0]);
  assert.deepEqual(clock.slept, []);
});

test("a port that frees up within the deadline is waited for, every 250 ms", async () => {
  const clock = fake([true, true, true, false]);
  assert.equal(await waitForPort(15_000, clock), true);
  assert.equal(POLL_MS, 250);
  assert.deepEqual(clock.asked, [0, 250, 500, 750]);
  assert.deepEqual(clock.slept, [250, 250, 250]);
});

test("a port still taken at the deadline is not free, and the last ask is at the deadline", async () => {
  const clock = fake([]);
  assert.equal(await waitForPort(1000, clock), false);
  assert.deepEqual(clock.asked, [0, 250, 500, 750, 1000]);
});
