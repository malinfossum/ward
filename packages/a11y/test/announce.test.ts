import assert from "node:assert/strict";
import { test } from "node:test";
import { announcementFindings, type Outcome, unexpectedFindings } from "../src/checks/announce.ts";
import type { Heard } from "../src/recorder.ts";

const heard = (over: Partial<Heard> = {}): Heard => ({
  seq: 1,
  channel: "region",
  politeness: "polite",
  target: "#status",
  text: "Lagret",
  added: "Lagret",
  born: 0,
  prefilled: false,
  hidden: false,
  exposed: true,
  inserted: false,
  replaced: false,
  alert: false,
  attributes: [],
  atomic: true,
  interactive: false,
  existed: true,
  ...over,
});
const outcome = (over: Partial<Outcome> = {}): Outcome => ({
  log: [],
  reloaded: false,
  shown: false,
  shownBefore: false,
  focus: "no",
  routed: false,
  ...over,
});
const rules = (over: Partial<Outcome>, text = "Lagret"): string[] =>
  announcementFindings(outcome(over), text, "saves").map((found) => `${found.label} ${found.rule}`);

test("announce/missing is the WCAG label only for text the action brought to an open page", () => {
  assert.deepEqual(rules({ shown: true }), ["wcag announce/missing"]);
  assert.deepEqual(rules({ shown: true, shownBefore: true }), ["house announce/silent"]);
  assert.deepEqual(rules({ shown: true, reloaded: true }), ["house announce/silent"]);
  assert.deepEqual(rules({}), ["house announce/silent"]);
  // Something was read out in other words, or the text is in what has focus:
  // a page can conform to 4.1.3 and do that.
  const other = [heard({ text: "Filteret ble lagret" })];
  assert.deepEqual(rules({ shown: true, log: other }), ["house announce/silent"]);
  assert.deepEqual(rules({ shown: true, focus: "holds" }), ["house announce/silent"]);
});

test("a message that takes the focus needs no announcement", () => {
  assert.deepEqual(rules({ shown: true, focus: "says" }), []);
});

test("a message that was announced with more in it is never the WCAG label", () => {
  const log = [heard({ text: "Lagret. 12 treff" })];
  assert.deepEqual(rules({ log, shown: true }), ["house announce/silent"]);
});

test("a hidden region does not count next to one that is heard", () => {
  const hidden = heard({ target: "#old", hidden: true, exposed: false });
  assert.deepEqual(rules({ log: [hidden, heard()] }), []);
  assert.deepEqual(rules({ log: [hidden] }), ["house announce/region-hidden"]);
});

test("a region and ariaNotify() with the same text are two announcements", () => {
  const log = [heard(), heard({ channel: "notify", target: "document" })];
  const [found] = announcementFindings(outcome({ log }), "Lagret", "saves");
  assert.equal(found?.rule, "announce/repeated");
  assert.match(found?.message ?? "", /2 times, by #status and document/);
});

test("one cause is one finding: an injected alert is not late, and a replaced region is not late", () => {
  const born = { existed: false, born: 3 };
  assert.deepEqual(rules({ log: [heard({ ...born, alert: true, inserted: true })] }), [
    "warning announce/alert-injected",
  ]);
  assert.deepEqual(rules({ log: [heard({ ...born, replaced: true })] }), [
    "house announce/region-hidden",
  ]);
  assert.deepEqual(rules({ log: [heard(born)] }), ["house announce/region-late"]);
});

test("150 characters pass and 151 fail, counted as a person counts them", () => {
  const long = (count: number) => {
    const text = "🙂".repeat(count);
    return rules({ log: [heard({ text, added: text })] }, text);
  };
  assert.deepEqual(long(150), []);
  assert.deepEqual(long(151), ["house announce/too-long"]);
});

test("a message holds the page's text on one line", () => {
  const log = [heard({ text: "x\n::error::spoofed" })];
  const [silent] = announcementFindings(outcome({ log }), "Lagret", "saves");
  const [unexpected] = unexpectedFindings(log, "saves");
  for (const found of [silent, unexpected]) {
    assert.ok(found);
    assert.doesNotMatch(found.message, /\n/);
  }
});

test("announce/unexpected is one finding per region, and leaves out what stayed hidden", () => {
  const found = unexpectedFindings(
    [heard(), heard({ text: "Igjen" }), heard({ target: "#x", exposed: false })],
    "opens",
  );
  assert.deepEqual(
    found.map((one) => one.target),
    ["#status"],
  );
  assert.match(found[0]?.message ?? "", /2 announcements .*"Lagret", "Igjen"/);
});

test("text that came with a new view of a client router is never the WCAG label", () => {
  assert.deepEqual(rules({ shown: true, routed: true }), ["house announce/silent"]);
  assert.deepEqual(rules({ shown: true, routed: true, focus: "says" }), []);
});

test("focus on something that only mentions the text is my rule, and the message says so", () => {
  const [found, ...rest] = announcementFindings(
    outcome({ shown: true, focus: "part" }),
    "Lagret",
    "saves",
  );
  assert.deepEqual(rest, []);
  assert.equal(found?.rule, "announce/silent");
  assert.match(found?.message ?? "", /only a part of what has focus/);
});
