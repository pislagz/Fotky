import { describe, expect, it } from "vitest";
import { MAX_GRID_HEIGHT, bucketAtIndex, itemAtViewportMiddle, makeLayout, placeholderSize, touchesWindow, windowOf } from "./fullHeight";

const days = [
  { key: "2020-01-01", count: 10 },
  { key: "2020-01-02", count: 30 },
  { key: "2020-02-01", count: 60 },
];

describe("bucketAtIndex", () => {
  it("maps a photo number (from the oldest) to its day", () => {
    expect(bucketAtIndex(days, 100, 0)).toBe("2020-01-01");
    expect(bucketAtIndex(days, 100, 9)).toBe("2020-01-01");
    expect(bucketAtIndex(days, 100, 10)).toBe("2020-01-02");
    expect(bucketAtIndex(days, 100, 40)).toBe("2020-02-01");
    expect(bucketAtIndex(days, 100, 5000)).toBe("2020-02-01");
  });
  it("scales the counts to the filtered total", () => {
    // a filter keeps 10 of 100 photos: the middle photo is still in the middle day span
    expect(bucketAtIndex(days, 10, 0)).toBe("2020-01-01");
    expect(bucketAtIndex(days, 10, 2)).toBe("2020-01-02");
    expect(bucketAtIndex(days, 10, 9)).toBe("2020-02-01");
  });
  it("has no answer without counts", () => {
    expect(bucketAtIndex([], 10, 3)).toBeNull();
    expect(bucketAtIndex(days, 0, 0)).toBeNull();
  });
});

describe("windowOf", () => {
  it("numbers rows from the oldest photo", () => {
    // 1000 photos, the newest 200 loaded, 5 columns
    expect(windowOf(1000, 0, 200, 5)).toEqual({ rowCount: 200, start: 160 });
    // the window ends 300 photos before the newest
    expect(windowOf(1000, 300, 200, 5)).toEqual({ rowCount: 200, start: 100 });
  });
  it("keeps the same rows when the density changes", () => {
    const five = windowOf(1000, 0, 200, 5);
    const three = windowOf(1000, 0, 200, 3);
    expect(three.rowCount).toBe(334);
    // the first loaded photo (index 800) is in row 266 at 3 columns, 160 at 5
    expect(five.start * 5).toBe(800);
    expect(Math.floor(800 / 3)).toBe(three.start);
  });
});

describe("layout", () => {
  const layout = makeLayout(100, 60, Array(20).fill(50), 40, 10);
  it("is as tall as the whole library", () => {
    expect(layout.total).toBe(10 + 80 * 40 + 20 * 50);
  });
  it("maps rows to offsets and back", () => {
    for (const row of [0, 1, 59, 60, 61, 79, 80, 81, 99]) {
      expect(layout.rowAt(layout.offsetOf(row) + 1)).toBe(row);
    }
    expect(layout.offsetOf(60)).toBe(10 + 60 * 40);
    expect(layout.offsetOf(80)).toBe(10 + 60 * 40 + 20 * 50);
    expect(layout.rowAt(1e9)).toBe(99);
  });
  it("tells when the viewport is clear of the loaded rows", () => {
    expect(touchesWindow(layout, 0, 300, 3)).toBe(false);
    expect(touchesWindow(layout, layout.offsetOf(60), 300, 3)).toBe(true);
    expect(touchesWindow(layout, layout.offsetOf(57), 100, 3)).toBe(true);
    expect(touchesWindow(makeLayout(100, 0, [], 40), 0, 300, 3)).toBe(false);
  });
  it("finds the photo at the middle of the viewport", () => {
    expect(itemAtViewportMiddle(makeLayout(100, 0, [], 40), 1000, 400, 5)).toBe(30 * 5);
  });
});

describe("huge libraries", () => {
  it("squeezes the placeholders under the browser's element height limit", () => {
    // 300k photos on one column of ~390 px rows is far past 33M px
    const rows = 300_000;
    const rowHeight = 390;
    const p = placeholderSize(rows, rowHeight);
    expect(p).toBeLessThan(rowHeight);
    const layout = makeLayout(rows, 200_000, Array(300).fill(rowHeight), p);
    expect(layout.total).toBeLessThanOrEqual(MAX_GRID_HEIGHT);
    // still a bijection near the window
    expect(layout.rowAt(layout.offsetOf(200_100) + 1)).toBe(200_100);
    expect(layout.rowAt(layout.offsetOf(150_000) + 1)).toBe(150_000);
  });
  it("leaves ordinary libraries at true size", () => {
    expect(placeholderSize(20_000, 130)).toBe(130);
  });
  it("maps a 50% scroll offset to the middle photo even when squeezed", () => {
    const rows = 300_000;
    const layout = makeLayout(rows, 0, [], placeholderSize(rows, 390));
    expect(layout.rowAt(layout.total / 2)).toBeGreaterThan(rows / 2 - 2);
    expect(layout.rowAt(layout.total / 2)).toBeLessThan(rows / 2 + 2);
  });
});
