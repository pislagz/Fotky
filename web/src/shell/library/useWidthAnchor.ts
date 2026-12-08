import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import type { GridLayout } from "./fullHeight";
import type { LibraryRow } from "./rows";
import { type WidthAnchor, captureAnchor, restoreScrollTop } from "./widthAnchor";

const MAX_REASSERTS = 4;

// #601: keeps the photos in view when the grid's width or column count
// changes (sidebar collapse, window resize, rotation), on every resize frame,
// before paint. `resetKey` changes for a deliberate zoom, which has its own
// anchor: this hook then only lets go of the old one.
export function useWidthAnchor({
  scrollRef,
  layout,
  rows,
  columns,
  width,
  resetKey,
}: {
  scrollRef: RefObject<HTMLElement | null>;
  layout: GridLayout;
  rows: LibraryRow[];
  columns: number;
  width: number;
  resetKey: unknown;
}) {
  const live = useRef({ layout, rows, columns });
  live.current = { layout, rows, columns };
  const anchor = useRef<WidthAnchor | null>(null);
  const previous = useRef({ width, columns, resetKey });
  // The scrollTop still to reach: the scroller's content height catches up
  // with the new layout one render later, until then the browser clamps.
  const pending = useRef<{ top: number; left: number } | null>(null);
  // Where the last restore left the scroller. Until the user moves it, the
  // anchor stays the original photo: re-reading it from the new layout would
  // swap it for the first photo of its (now different) row and drift on the
  // way back.
  const restoredAt = useRef<number | null>(null);

  const capture = () => {
    const element = scrollRef.current;
    if (!element || pending.current) return;
    if (restoredAt.current !== null && anchor.current) {
      if (Math.abs(element.scrollTop - restoredAt.current) <= 1.5) return;
      restoredAt.current = null;
    }
    const { layout: l, rows: r, columns: c } = live.current;
    anchor.current = captureAnchor(l, r, c, element.scrollTop);
  };

  // Every render: restore (width changed), keep pushing a pending position,
  // or remember where things are (nothing changed).
  useLayoutEffect(() => {
    const element = scrollRef.current;
    const before = previous.current;
    previous.current = { width, columns, resetKey };
    if (!element) return;
    if (before.resetKey !== resetKey) {
      pending.current = null;
      anchor.current = null;
      restoredAt.current = null;
      return;
    }
    if (before.width !== width || before.columns !== columns) {
      if (before.width <= 0 || width <= 0 || !anchor.current) return capture();
      const top = restoreScrollTop(anchor.current, layout, rows, columns, element.clientHeight);
      element.scrollTop = top;
      restoredAt.current = top;
      pending.current = Math.abs(element.scrollTop - top) > 1 ? { top, left: MAX_REASSERTS } : null;
      return;
    }
    const wanted = pending.current;
    if (wanted) {
      element.scrollTop = wanted.top;
      if (Math.abs(element.scrollTop - wanted.top) <= 1 || wanted.left <= 1) pending.current = null;
      else wanted.left -= 1;
      return;
    }
    capture();
  });

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.addEventListener("scroll", capture, { passive: true });
    return () => element.removeEventListener("scroll", capture);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollRef]);
}
