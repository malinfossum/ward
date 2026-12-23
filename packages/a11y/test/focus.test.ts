import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CHANGED_MIN,
  clipAround,
  insideBand,
  MARGIN,
  maskOf,
  WIDE_MARGIN,
} from "../src/checks/focus.ts";

const VIEW = { width: 1280, height: 720 };

test("the compare's numbers are the ones measured on Linux", () => {
  assert.deepEqual([CHANGED_MIN, MARGIN, WIDE_MARGIN], [30, 8, 32]);
});

test("a clip is the box and its margin in whole pixels", () => {
  assert.deepEqual(clipAround({ x: 100.4, y: 50.6, width: 80, height: 20.2 }, 8, VIEW), {
    x: 92,
    y: 42,
    width: 97,
    height: 37,
  });
});

test("a clip at the edge of the viewport is cut to it", () => {
  // The top left corner, and a box that runs past the right and bottom edges.
  assert.deepEqual(clipAround({ x: 0, y: 0, width: 60, height: 20 }, 8, VIEW), {
    x: 0,
    y: 0,
    width: 68,
    height: 28,
  });
  assert.deepEqual(clipAround({ x: 1240, y: 700, width: 100, height: 40 }, 32, VIEW), {
    x: 1208,
    y: 668,
    width: 72,
    height: 52,
  });
});

test("a box wholly outside the viewport has no clip", () => {
  assert.equal(clipAround({ x: -10000, y: 10, width: 120, height: 20 }, 32, VIEW), null);
  assert.equal(clipAround({ x: 10, y: 900, width: 120, height: 20 }, 8, VIEW), null);
});

test("a mask is 1 inside a hole and 0 elsewhere, cut to the clip", () => {
  // A field's content box that runs past the clip's right edge.
  const clip = { x: 10, y: 10, width: 6, height: 4 };
  const mask = maskOf(clip, [{ outer: { x: 12, y: 11, width: 10, height: 2 } }]);
  const rows = [...Array(4).keys()].map((row) => [...mask.subarray(row * 6, row * 6 + 6)].join(""));
  assert.deepEqual(rows, ["000000", "001111", "001111", "000000"]);
  assert.equal(
    maskOf(clip, []).every((byte) => byte === 0),
    true,
  );
});

test("the box inside the border band takes each border off, and 1 px where there is none", () => {
  // A button with a 2 px border, and a link with none.
  assert.deepEqual(insideBand({ x: 10, y: 20, width: 80, height: 30 }, [2, 2, 2, 2]), {
    x: 12,
    y: 22,
    width: 76,
    height: 26,
  });
  assert.deepEqual(insideBand({ x: 10.4, y: 20.6, width: 50, height: 18 }, [0, 0, 0, 0]), {
    x: 11,
    y: 22,
    width: 48,
    height: 16,
  });
});

test("the mask is exactly the border band: not the inside, and not one pixel outside", () => {
  const box = { x: 2, y: 2, width: 4, height: 4 };
  const clip = { x: 0, y: 0, width: 8, height: 8 };
  const mask = maskOf(clip, [{ outer: box, inner: insideBand(box, [1, 1, 1, 1]) }]);
  const rows = [...Array(8).keys()].map((row) => [...mask.subarray(row * 8, row * 8 + 8)].join(""));
  assert.deepEqual(rows, [
    "00000000",
    "00000000",
    "00111100",
    "00100100",
    "00100100",
    "00111100",
    "00000000",
    "00000000",
  ]);
});
