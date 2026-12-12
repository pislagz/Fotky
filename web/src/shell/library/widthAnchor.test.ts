import { describe, expect, it } from "vitest";
import type { AssetListItem } from "../../api";
import { makeLayout } from "./fullHeight";
import { buildRows } from "./rows";
import { captureAnchor, restoreScrollTop } from "./widthAnchor";

const item = (i: number) => ({ id: `a${i}`, date: "2020-01-01T00:00:00" }) as unknown as AssetListItem;
const items = (n: number) => Array.from({ length: n }, (_, i) => item(i));

// A fully loaded oldest-first list at `columns` with square rows `size` tall.
function fixture(n: number, columns: number, size: number) {
  const rows = buildRows(items(n), "all", columns, true, n);
  const layout = makeLayout(rows.length, 0, rows.map(() => size), size);
  return { rows, layout };
}

describe("width anchor", () => {
  it("keeps the first fully visible photo at the same viewport offset across column counts", () => {
    const before = fixture(1000, 5, 100);
    // Row 20 starts at 2000; a scrollTop of 1950 cuts row 19, so row 20 is the first fully visible.
    const anchor = captureAnchor(before.layout, before.rows, 5, 1950)!;
    expect(anchor.assetId).toBe("a100");
    expect(anchor.viewportY).toBe(50);
    for (const [columns, size] of [[3, 150], [7, 70], [10, 40]] as const) {
      const after = fixture(1000, columns, size);
      const top = restoreScrollTop(anchor, after.layout, after.rows, columns, 800);
      const row = after.rows.findIndex((r) => r.type !== "header" && r.items.some((i) => i.id === "a100"));
      expect(after.layout.offsetOf(row) - top).toBe(50);
    }
  });

  it("uses the photo number over a placeholder row and converts it by column count", () => {
    // 1000 photos, none loaded around the viewport: every row is a placeholder.
    const layout = makeLayout(200, 150, [100, 100], 100);
    const anchor = captureAnchor(layout, [], 5, 3000)!;
    expect(anchor.assetId).toBeNull();
    expect(anchor.itemIndex).toBe(150); // row 30 * 5 columns
    const after = makeLayout(Math.ceil(1000 / 8), 0, [], 60);
    // Photo 150 is row 18 of an 8-column grid, 60px each.
    expect(restoreScrollTop(anchor, after, [], 8, 800)).toBe(18 * 60 - anchor.viewportY);
  });

  it("clamps to the scrollable range", () => {
    const { rows, layout } = fixture(50, 5, 100);
    const anchor = captureAnchor(layout, rows, 5, 1000 - 400)!; // the last rows
    const narrow = fixture(50, 2, 100);
    const top = restoreScrollTop(anchor, narrow.layout, narrow.rows, 2, 400);
    expect(top).toBeLessThanOrEqual(narrow.layout.total - 400);
    expect(top).toBeGreaterThanOrEqual(0);
  });

  it("has no anchor for an empty grid", () => {
    expect(captureAnchor(makeLayout(0, 0, [], 100), [], 5, 0)).toBeNull();
  });
});
