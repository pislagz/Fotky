import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LibraryRow } from "./rows";
import { JUMP_DEBOUNCE_MS, useFullHeightGrid } from "./useFullHeightGrid";

const DAYS = [
  { key: "2020-01-01", count: 500 },
  { key: "2020-06-01", count: 500 },
];

function gridRow(index: number): LibraryRow {
  return { type: "grid", key: `r${index}`, label: "", items: [] };
}

function scroller(height = 800) {
  const element = document.createElement("div");
  Object.defineProperty(element, "clientHeight", { value: height });
  return { current: element };
}

function setup(over: Partial<Parameters<typeof useFullHeightGrid>[0]> = {}) {
  const scrollRef = scroller();
  const onJump = vi.fn();
  // 1000 photos, 5 columns: 200 rows of 100 px; the newest 100 photos (20 rows) loaded.
  const props = {
    enabled: true,
    scrollRef,
    rows: Array.from({ length: 20 }, (_, i) => gridRow(i)),
    rowSize: () => 100,
    rowHeight: 100,
    columns: 5,
    total: 1000,
    newerLeft: 0,
    itemCount: 100,
    buckets: DAYS,
    onJump,
    ...over,
  };
  const hook = renderHook((p: typeof props) => useFullHeightGrid(p), { initialProps: props });
  return { scrollRef, onJump, hook, props };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const scrollTo = (element: HTMLElement, top: number) => {
  element.scrollTop = top;
  element.dispatchEvent(new Event("scroll"));
};

describe("useFullHeightGrid (#601)", () => {
  it("sizes the grid for the whole library from the counts", () => {
    const { hook } = setup();
    expect(hook.result.current.layout.rowCount).toBe(200);
    expect(hook.result.current.layout.total).toBe(200 * 100);
    expect(hook.result.current.layout.start).toBe(180);
  });

  it("keeps the same photos in the same rows when the density changes", () => {
    const { hook, props } = setup();
    const photoAt = (layout: { start: number }, columns: number) => layout.start * columns;
    expect(photoAt(hook.result.current.layout, 5)).toBe(900);
    hook.rerender({ ...props, columns: 4, rows: Array.from({ length: 25 }, (_, i) => gridRow(i)) });
    expect(hook.result.current.layout.rowCount).toBe(250);
    // the window's first photo (900) now sits in row 225
    expect(hook.result.current.layout.start).toBe(225);
  });

  it("jumps once, to the position the drag came to rest at", () => {
    const { scrollRef, onJump } = setup();
    // a drag over the scrollbar: many scroll events, ending at 50%
    for (const top of [2000, 5000, 8000, 10000]) {
      scrollTo(scrollRef.current, top);
      act(() => void vi.advanceTimersByTime(JUMP_DEBOUNCE_MS / 3));
    }
    expect(onJump).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(JUMP_DEBOUNCE_MS));
    expect(onJump).toHaveBeenCalledTimes(1);
    // 10000 + 400 = row 104 -> photo 520 of 1000: the second day
    expect(onJump).toHaveBeenCalledWith("2020-06-01");
  });

  it("does not jump while the viewport is on the loaded rows", () => {
    const { scrollRef, onJump } = setup();
    scrollTo(scrollRef.current, 18000);
    act(() => void vi.advanceTimersByTime(JUMP_DEBOUNCE_MS * 2));
    expect(onJump).not.toHaveBeenCalled();
  });

  it("scales the counts to the filtered total", () => {
    const { scrollRef, onJump } = setup({ total: 100, itemCount: 10, rows: [gridRow(0), gridRow(1)] });
    // 20 rows of 100 px; the window is the last two rows. Row 5 -> photo 25 of 100
    scrollTo(scrollRef.current, 400);
    act(() => void vi.advanceTimersByTime(JUMP_DEBOUNCE_MS * 2));
    expect(onJump).toHaveBeenCalledWith("2020-01-01");
  });
});
