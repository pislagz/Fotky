import { type RefObject, useEffect, useMemo, useRef } from "react";
import { type CountBucket, bucketAtIndex, itemAtViewportMiddle, makeLayout, placeholderSize, touchesWindow, windowOf } from "./fullHeight";
import type { LibraryRow } from "./rows";

// A drag over the scrollbar fires scroll events all the way; only the position
// it rests at (this long) is loaded.
export const JUMP_DEBOUNCE_MS = 150;
const WINDOW_MARGIN_ROWS = 3;

// #601: sizes the Library grid for the whole library (see fullHeight.ts) and,
// when the viewport leaves the loaded rows, asks for a window around the date
// there (`onJump` gets a day key; the caller anchors the asset list to it).
// Without `enabled` or a known `total` the layout is just the loaded rows.
export function useFullHeightGrid({
  enabled,
  scrollRef,
  rows,
  rowSize,
  rowHeight,
  columns,
  total,
  newerLeft,
  itemCount,
  buckets,
  inset = 0,
  onJump,
}: {
  enabled: boolean;
  scrollRef: RefObject<HTMLElement | null>;
  rows: LibraryRow[];
  rowSize: (row: LibraryRow) => number;
  // Height of one ordinary grid row: what a placeholder row measures.
  rowHeight: number;
  columns: number;
  total: number | null;
  newerLeft: number;
  itemCount: number;
  // `/summary` day counts, oldest first.
  buckets: readonly CountBucket[] | null;
  inset?: number;
  onJump: (dayKey: string) => void;
}) {
  const virtual = enabled && total !== null && total > 0 && columns > 0 && rowHeight > 0;
  const { rowCount, start } = virtual ? windowOf(total, newerLeft, itemCount, columns) : { rowCount: rows.length, start: 0 };
  const rowSizeRef = useRef(rowSize);
  rowSizeRef.current = rowSize;
  // `rowHeight` stands for the width-dependent part of every row size.
  const layout = useMemo(
    () => makeLayout(rowCount, start, rows.map((row) => rowSizeRef.current(row)), virtual ? placeholderSize(rowCount, rowHeight) : rowHeight, inset),
    [rows, rowCount, start, rowHeight, inset, virtual],
  );

  const live = useRef({ layout, columns, total, buckets, onJump });
  live.current = { layout, columns, total, buckets, onJump };
  // The row the last jump aimed at, until its window is on screen.
  const jumpRow = useRef<number | null>(null);
  const hasBuckets = buckets !== null;
  useEffect(() => {
    const element = scrollRef.current;
    if (!virtual || !element) return;
    let timer: number | undefined;
    const check = () => {
      const { layout: current, columns: cols, total: all, buckets: counts, onJump: jump } = live.current;
      const top = element.scrollTop;
      const height = element.clientHeight;
      if (touchesWindow(current, top, height, WINDOW_MARGIN_ROWS)) {
        jumpRow.current = null;
        return;
      }
      const loaded = current.windowSizes.length;
      if (jumpRow.current !== null && loaded > 0) {
        // The jump's window loaded, but the counts were only approximate (a
        // filter is on): show the window instead of grey rows.
        const row = Math.min(Math.max(jumpRow.current, current.start), current.start + loaded - 1);
        element.scrollTop = current.offsetOf(row) - height / 2 + current.sizeOf(row) / 2;
        element.dispatchEvent(new Event("scroll"));
        jumpRow.current = null;
        return;
      }
      if (!counts || all === null) return;
      const index = itemAtViewportMiddle(current, top, height, cols);
      const day = bucketAtIndex(counts, all, index);
      if (!day) return;
      jumpRow.current = Math.floor(index / cols);
      jump(day);
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(check, JUMP_DEBOUNCE_MS);
    };
    element.addEventListener("scroll", schedule, { passive: true });
    schedule();
    return () => {
      window.clearTimeout(timer);
      element.removeEventListener("scroll", schedule);
    };
  }, [virtual, scrollRef, layout, hasBuckets]);

  return { virtual, layout };
}
