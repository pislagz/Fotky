import { describe, expect, it } from "vitest";
import { SCRUBBER_HANDLE_PX, handleTop, scrollTopAt } from "./Scrubber";

describe("scrubber mapping", () => {
  it("is linear over the whole scroll height and keeps the handle inside the track", () => {
    const track = 600;
    const scrollable = 1_000_000;
    expect(handleTop(0, scrollable, track)).toBe(0);
    expect(handleTop(scrollable, scrollable, track)).toBe(track - SCRUBBER_HANDLE_PX);
    expect(handleTop(scrollable / 2, scrollable, track)).toBe((track - SCRUBBER_HANDLE_PX) / 2);
  });
  it("inverts: dragging to the bottom reaches the end, past it clamps", () => {
    const track = 600;
    expect(scrollTopAt(track - SCRUBBER_HANDLE_PX, 5000, track)).toBe(5000);
    expect(scrollTopAt(9999, 5000, track)).toBe(5000);
    expect(scrollTopAt(-20, 5000, track)).toBe(0);
    expect(scrollTopAt((track - SCRUBBER_HANDLE_PX) / 4, 4000, track)).toBe(1000);
  });
  it("copes with nothing to scroll", () => {
    expect(handleTop(0, 0, 600)).toBe(0);
    expect(scrollTopAt(10, 100, 30)).toBe(0);
  });
});
