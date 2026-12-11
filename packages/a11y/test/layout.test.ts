import assert from "node:assert/strict";
import { test } from "node:test";
import {
  newlyClipped,
  overlapFindings,
  reflowFindings,
  spacingFindings,
  targetFindings,
  zoomFindings,
} from "../src/checks/layout.ts";
import type { Clip } from "../src/inpage.ts";

const clip = (over: Partial<Clip> = {}): Clip => ({
  target: "#box",
  axis: "x",
  kind: "hidden",
  excepted: false,
  ...over,
});

const none = { clips: [], roots: [], pageScroll: false };

test("newlyClipped keeps only what the second read clips and the first did not", () => {
  const before = [clip({ target: "#old" })];
  const after = [clip({ target: "#old" }), clip({ target: "#new" }), clip({ axis: "y" })];
  assert.deepEqual(
    newlyClipped(before, after, () => true).map((found) => `${found.axis} ${found.target}`),
    ["x #new", "y #box"],
  );
});

test("an element clipped at 320 px and at 1280 px is not a reflow finding", () => {
  const wide = [clip()];
  assert.deepEqual(reflowFindings("/", { ...none, clips: [clip()] }, wide), []);
});

test("an element that clips and passes the edge at 320 px is one finding", () => {
  const narrow = {
    clips: [clip(), clip({ axis: "y" })],
    roots: [{ target: "#box", excepted: false }],
    pageScroll: true,
  };
  const findings = reflowFindings("/", narrow, []);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.rule, "layout/reflow");
  assert.equal(findings[0]?.label, "wcag");
  assert.equal(findings[0]?.criterion, "1.4.10");
  assert.match(findings[0]?.message ?? "", /passes the right edge/);
  assert.match(findings[0]?.message ?? "", /cuts off its content sideways/);
  assert.match(findings[0]?.message ?? "", /cuts off its content at the bottom/);
});

test("excepted content is a reflow-excepted warning, and ellipsis or clamp never count", () => {
  const narrow = {
    clips: [
      clip({ target: "#wrap", kind: "scroll", excepted: true }),
      clip({ target: "#name", kind: "ellipsis" }),
      clip({ target: "#teaser", axis: "y", kind: "clamp" }),
    ],
    roots: [],
    pageScroll: false,
  };
  const findings = reflowFindings("/", narrow, []);
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.target]),
    [["layout/reflow-excepted", "warning", "#wrap"]],
  );
});

test("a page that scrolls sideways with no element to blame is a finding on html", () => {
  const findings = reflowFindings("/", { ...none, pageScroll: true }, []);
  assert.deepEqual(
    findings.map((found) => [found.rule, found.target]),
    [["layout/reflow", "html"]],
  );
});

test("a page that scrolls sideways only because of excepted content gets the warning alone", () => {
  const narrow = { clips: [], roots: [{ target: "#t", excepted: true }], pageScroll: true };
  assert.deepEqual(
    reflowFindings("/", narrow, []).map((found) => [found.rule, found.target]),
    [["layout/reflow-excepted", "#t"]],
  );
});

test("text spacing fails what the override newly cuts off, once per element", () => {
  const before = [clip({ target: "#teaser", axis: "y", kind: "clamp" })];
  const after = [
    clip({ target: "#teaser", axis: "y", kind: "clamp" }),
    clip({ target: "#line" }),
    clip({ target: "#line", axis: "y" }),
  ];
  const findings = spacingFindings("/", before, after);
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.criterion, found.target]),
    [["layout/text-spacing", "wcag", "1.4.12", "#line"]],
  );
  assert.match(
    findings[0]?.message ?? "",
    /cuts off its text sideways and cuts off its text at the bottom/,
  );
});

test("text that starts to end in an ellipsis under the override counts", () => {
  const findings = spacingFindings("/", [], [clip({ target: "#name", kind: "ellipsis" })]);
  assert.deepEqual(
    findings.map((found) => found.target),
    ["#name"],
  );
  assert.match(findings[0]?.message ?? "", /ends its text in an ellipsis/);
});

test("content that only starts to scroll under the override is not lost", () => {
  assert.deepEqual(spacingFindings("/", [], [clip({ kind: "scroll" })]), []);
});

test("a target too small at both widths is one finding that names both sizes", () => {
  const findings = targetFindings(
    "/",
    [{ target: "#add", width: 32, height: 32 }],
    [{ target: "#add", width: 32, height: 32 }],
  );
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.target]),
    [["layout/target-44", "house", "#add"]],
  );
  assert.match(
    findings[0]?.message ?? "",
    /32 × 32 px at 320 px and 32 × 32 px at 1280 px\. A standalone target is at least 44 × 44 px\./,
  );
});

test("a target too small at 320 px only names 320 px only", () => {
  const findings = targetFindings("/", [{ target: "#grow", width: 32, height: 32 }], []);
  assert.equal(findings.length, 1);
  assert.match(findings[0]?.message ?? "", /at 320 px\./);
  assert.doesNotMatch(findings[0]?.message ?? "", /1280/);
});

test("zoom warns about what is newly cut off at 640 x 360, never about scrolling", () => {
  const wide = [clip({ target: "#teaser", axis: "y" })];
  const zoomed = [
    clip({ target: "#teaser", axis: "y" }),
    clip({ target: "#box", axis: "y" }),
    clip({ target: "#list", axis: "y", kind: "scroll" }),
  ];
  const findings = zoomFindings("/", wide, zoomed);
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.target]),
    [["layout/zoom-200", "warning", "#box"]],
  );
  assert.match(findings[0]?.message ?? "", /At 640 × 360/);
});

test("overlapping text is one finding per element, naming the other and both widths", () => {
  const pair = { target: "#s", other: "#p" };
  const findings = overlapFindings("/", [pair], [pair]);
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.target]),
    [["layout/text-overlap", "warning", "#s"]],
  );
  assert.equal(findings[0]?.message, "Its text overlaps the text of #p at 320 px and 1280 px.");
});
