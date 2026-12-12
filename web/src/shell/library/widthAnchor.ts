import type { GridLayout } from "./fullHeight";
import type { LibraryRow } from "./rows";

// #601: what stays put when the grid's width (sidebar, window, rotation) or
// column count changes: the first fully visible photo and where it sat in the
// viewport. Over a placeholder row there is no asset yet; its number from the
// oldest (row * columns) stands in.
export interface WidthAnchor {
  assetId: string | null;
  itemIndex: number;
  // Row top minus scrollTop at capture: 0 or a little more (fully visible).
  viewportY: number;
}

export function captureAnchor(layout: GridLayout, rows: readonly LibraryRow[], columns: number, scrollTop: number): WidthAnchor | null {
  if (layout.rowCount === 0 || columns <= 0) return null;
  let row = layout.rowAt(scrollTop);
  // Fully visible: a row cut by the top edge is skipped.
  if (layout.offsetOf(row) < scrollTop - 0.5 && row < layout.rowCount - 1) row++;
  // A header row has no photo; the photos right below it stand in.
  let loaded = rows[row - layout.start];
  while (loaded?.type === "header" && row < layout.rowCount - 1) {
    row++;
    loaded = rows[row - layout.start];
  }
  const assetId = loaded && loaded.type !== "header" ? (loaded.items[0]?.id ?? null) : null;
  return { assetId, itemIndex: row * columns, viewportY: layout.offsetOf(row) - scrollTop };
}

// scrollTop that puts the anchored photo back at the same viewport offset in
// the new layout (`rows`/`columns` already describe it).
export function restoreScrollTop(anchor: WidthAnchor, layout: GridLayout, rows: readonly LibraryRow[], columns: number, viewport: number): number {
  let row = -1;
  if (anchor.assetId) {
    const found = rows.findIndex((r) => r.type !== "header" && r.items.some((item) => item.id === anchor.assetId));
    if (found !== -1) row = layout.start + found;
  }
  if (row === -1) row = Math.floor(anchor.itemIndex / Math.max(1, columns));
  row = Math.min(Math.max(0, row), Math.max(0, layout.rowCount - 1));
  const target = layout.offsetOf(row) - anchor.viewportY;
  return Math.min(Math.max(0, layout.total - viewport), Math.max(0, target));
}
