import { readFileSync } from "node:fs";
import { Profiler } from "react";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssetDetailResponse, AssetListItem } from "../../api";
import { mockFetch } from "../../testHelpers";
import MobileViewer from "./MobileViewer";
import { ViewerActionsContext } from "./ViewerActionsContext";
import { setSharedLibraries } from "./librarySharing";

function makeItem(id: string, overrides: Partial<AssetListItem> = {}): AssetListItem {
  return {
    id,
    filename: `${id}.jpg`,
    date: "2024-05-10T10:00:00",
    is_video: false,
    is_live_photo: false,
    favorite: false,
    width: 100,
    height: 100,
    duration: null,
    ...overrides,
  };
}

function makeDetail(id: string, overrides: Partial<AssetDetailResponse> = {}): AssetDetailResponse {
  return {
    id,
    filename: `${id}.jpg`,
    original_filename: `${id}.jpg`,
    title: null,
    description: null,
    date_created: "2024-05-10T10:00:00",
    date_added: "2024-05-10T10:00:00",
    date_modified: "2024-05-10T10:00:00",
    favorite: false,
    hidden: false,
    is_video: false,
    is_live_photo: false,
    is_screenshot: false,
    is_selfie: false,
    is_portrait: false,
    is_panorama: false,
    is_hdr: false,
    is_slow_mo: false,
    is_burst: false,
    width: 100,
    height: 100,
    original_filesize: 1_500_000,
    latitude: null,
    longitude: null,
    place: "San Francisco",
    place_country_code: "US",
    place_address: "San Francisco, CA",
    camera_make: "Apple",
    camera_model: "iPhone 15 Pro",
    has_edited: false,
    original_available: true,
    has_live_photo_video: false,
    people: ["Alex"],
    albums: ["Trip"],
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window.navigator as { connection?: unknown }).connection;
});

function mockDetail(details: Record<string, AssetDetailResponse>) {
  return mockFetch((url) => {
    const match = url.match(/^\/api\/libraries\/1\/assets\/([^/?]+)$/);
    if (match && details[match[1]]) return details[match[1]];
    throw new Error(`unexpected request: ${url}`);
  });
}

// One-finger drag with a controlled clock, so velocity is deterministic.
function drag(stage: HTMLElement, from: [number, number], to: [number, number], ms: number) {
  let now = 1_000_000;
  const spy = vi.spyOn(Date, "now").mockImplementation(() => now);
  fireEvent.touchStart(stage, { touches: [{ clientX: from[0], clientY: from[1] }] });
  now += ms;
  fireEvent.touchMove(stage, { touches: [{ clientX: to[0], clientY: to[1] }] });
  fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: to[0], clientY: to[1] }] });
  spy.mockRestore();
}

function stubMatchMedia(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}

// #552: Copy Link shows only for a shared library; most tests want it on.
beforeEach(() => setSharedLibraries([1]));

describe("MobileViewer", () => {
  it("shows the preview thumb first and requests the original only after zooming in", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);

    const stage = screen.getByTestId("mobile-viewer-stage");
    const media = () => stage.querySelector("img") as HTMLImageElement;
    expect(media().src).toContain("/thumb/a1?size=preview");
    expect(media().src).not.toContain("/original/");

    // Double tap: two touchStarts at the same point within the double-tap window.
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });

    await waitFor(() => expect(media().src).toContain("/original/a1"));
  });

  it("zooms to the edited version when the asset has one", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1", { has_edited: true }) });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);

    const stage = screen.getByTestId("mobile-viewer-stage");
    const media = () => stage.querySelector("img") as HTMLImageElement;

    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });

    await waitFor(() => expect(media().src).toContain("/original/a1"));
    expect(media().src).toContain("version=edited");
  });

  it("closes on the back chevron", () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });
    const onClose = vi.fn();

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText("Close"));

    expect(onClose).toHaveBeenCalled();
  });

  it("does not dismiss on a swipe down shorter than the threshold", () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });
    const onClose = vi.fn();

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={onClose} />);
    const stage = screen.getByTestId("mobile-viewer-stage");

    drag(stage, [200, 200], [200, 260], 400);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("dismisses on a swipe down past the threshold", () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });
    const onClose = vi.fn();

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={onClose} />);
    const stage = screen.getByTestId("mobile-viewer-stage");

    drag(stage, [200, 200], [200, 340], 400);
    expect(onClose).toHaveBeenCalled();
  });

  it("dismisses on a short fast flick down (velocity above 0.6 px/ms)", () => {
    mockDetail({ a1: makeDetail("a1") });
    const onClose = vi.fn();
    render(<MobileViewer libraryId={1} items={[makeItem("a1")]} index={0} onIndexChange={() => {}} onClose={onClose} />);
    drag(screen.getByTestId("mobile-viewer-stage"), [200, 200], [200, 260], 60); // 1 px/ms
    expect(onClose).toHaveBeenCalled();
  });

  it("scales the photo down and fades the background while dragging down, then springs back", () => {
    stubMatchMedia(false);
    mockDetail({ a1: makeDetail("a1") });
    render(<MobileViewer libraryId={1} items={[makeItem("a1")]} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    const stage = screen.getByTestId("mobile-viewer-stage");
    const root = screen.getByTestId("mobile-viewer");

    let now = 5_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 200 }] });
    now += 900;
    fireEvent.touchMove(stage, { touches: [{ clientX: 200, clientY: 290 }] });
    // 90 px of 300: 30 % of the way to scale 0.8 and a 70 % background.
    expect(stage.style.transform).toMatch(/^translate\(0px, 90px\) scale\(0\.94/);
    expect(root.style.backgroundColor).toContain("70%");

    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 200, clientY: 290 }] });
    vi.mocked(Date.now).mockRestore();
    expect(stage.style.transform).toBe("");
    expect(stage.style.transition).toContain("250ms");
  });

  it("swipes to the next item on a swipe left", () => {
    const items = [makeItem("a1"), makeItem("a2"), makeItem("a3")];
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2"), a3: makeDetail("a3") });
    const onIndexChange = vi.fn();

    render(<MobileViewer libraryId={1} items={items} index={1} onIndexChange={onIndexChange} onClose={() => {}} />);
    const stage = screen.getByTestId("mobile-viewer-stage");

    drag(stage, [600, 200], [300, 200], 600); // 300 px of a 1024 px window = 29 %, 0.5 px/ms
    expect(onIndexChange).toHaveBeenCalledWith(2);
  });

  it("swipes to the previous item on a swipe right", () => {
    const items = [makeItem("a1"), makeItem("a2"), makeItem("a3")];
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2"), a3: makeDetail("a3") });
    const onIndexChange = vi.fn();

    render(<MobileViewer libraryId={1} items={items} index={1} onIndexChange={onIndexChange} onClose={() => {}} />);
    const stage = screen.getByTestId("mobile-viewer-stage");

    drag(stage, [100, 200], [400, 200], 800);
    expect(onIndexChange).toHaveBeenCalledWith(0);
  });

  it("does not page on a short, slow drag (under 15 % and 0.25 px/ms) and settles back", () => {
    const onIndexChange = vi.fn();
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    render(
      <MobileViewer libraryId={1} items={[makeItem("a1"), makeItem("a2")]} index={0} onIndexChange={onIndexChange} onClose={() => {}} />,
    );
    drag(screen.getByTestId("mobile-viewer-stage"), [600, 200], [500, 200], 1000);
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it("commits a flick over 0.25 px/ms and a 15 % drag, like iOS Photos", () => {
    const onIndexChange = vi.fn();
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    render(
      <MobileViewer libraryId={1} items={[makeItem("a1"), makeItem("a2")]} index={0} onIndexChange={onIndexChange} onClose={() => {}} />,
    );
    drag(screen.getByTestId("mobile-viewer-stage"), [400, 200], [240, 200], 1000); // 160 px = 15.6 %, slow
    expect(onIndexChange).toHaveBeenCalledWith(1);
  });

  it("pages on a short fast flick (above 0.25 px/ms)", () => {
    const onIndexChange = vi.fn();
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    render(
      <MobileViewer libraryId={1} items={[makeItem("a1"), makeItem("a2")]} index={0} onIndexChange={onIndexChange} onClose={() => {}} />,
    );
    drag(screen.getByTestId("mobile-viewer-stage"), [300, 200], [200, 200], 100); // 1 px/ms
    expect(onIndexChange).toHaveBeenCalledWith(1);
  });

  it("moves the strip with the finger, rubber-bands at the ends and settles with the 220 ms ease", () => {
    stubMatchMedia(false);
    vi.useFakeTimers();
    try {
      const onIndexChange = vi.fn();
      mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
      const { container } = render(
        <MobileViewer libraryId={1} items={[makeItem("a1"), makeItem("a2")]} index={0} onIndexChange={onIndexChange} onClose={() => {}} />,
      );
      const stage = screen.getByTestId("mobile-viewer-stage");
      const strip = container.querySelector(".mobile-viewer__strip") as HTMLElement;

      // Dragging left moves the strip by exactly the finger distance.
      fireEvent.touchStart(stage, { touches: [{ clientX: 600, clientY: 200 }] });
      fireEvent.touchMove(stage, { touches: [{ clientX: 500, clientY: 200 }] });
      expect(strip.style.transform).toContain("+ -100px");
      // Dragging right on the first item (no previous) is rubber-banded.
      fireEvent.touchMove(stage, { touches: [{ clientX: 800, clientY: 200 }] });
      const banded = Number(/\+ ([\d.]+)px/.exec(strip.style.transform)?.[1]);
      expect(banded).toBeGreaterThan(0);
      expect(banded).toBeLessThan(200);
      fireEvent.touchMove(stage, { touches: [{ clientX: 200, clientY: 200 }] });
      fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 200, clientY: 200 }] });

      // Committed: animates to one page + gap over 220 ms, then swaps the item.
      expect(strip.style.transition).toContain("220ms cubic-bezier(0.25, 0.8, 0.3, 1)");
      expect(strip.style.transform).toContain(`+ -${1024 + 16}px`);
      expect(onIndexChange).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(220);
      });
      expect(onIndexChange).toHaveBeenCalledWith(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives each photo a fresh <img>, so the previous photo cannot flash after a swipe (#488)", () => {
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    const items = [makeItem("a1"), makeItem("a2")];
    const { container, rerender } = render(
      <MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const before = container.querySelector(".mobile-viewer__page--current img") as HTMLImageElement;
    rerender(<MobileViewer libraryId={1} items={items} index={1} onIndexChange={() => {}} onClose={() => {}} />);
    const after = container.querySelector(".mobile-viewer__page--current img") as HTMLImageElement;
    expect(after).not.toBe(before);
    expect(after.getAttribute("src")).toContain("a2");
  });

  it("preloads the neighbours' previews, nothing larger", () => {
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2"), a3: makeDetail("a3") });
    const { container } = render(
      <MobileViewer libraryId={1} items={[makeItem("a1"), makeItem("a2"), makeItem("a3")]} index={1} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const srcs = Array.from(container.querySelectorAll(".mobile-viewer__stage img")).map((img) => (img as HTMLImageElement).getAttribute("src"));
    expect(srcs).toContain("/api/libraries/1/thumb/a1?size=preview");
    expect(srcs).toContain("/api/libraries/1/thumb/a3?size=preview");
    expect(srcs.some((src) => src?.includes("/original/"))).toBe(false);
  });

  it("pinch is clamped to 1-6 and zooms about the pinch midpoint", () => {
    mockDetail({ a1: makeDetail("a1") });
    const { container } = render(
      <MobileViewer libraryId={1} items={[makeItem("a1", { width: 4000, height: 3000 })]} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const stage = screen.getByTestId("mobile-viewer-stage");
    const still = container.querySelector(".viewer-still") as HTMLElement;
    const two = (a: number, b: number) => [
      { clientX: 500 - a, clientY: 400 },
      { clientX: 500 + b, clientY: 400 },
    ];
    fireEvent.touchStart(stage, { touches: two(50, 50) });
    fireEvent.touchMove(stage, { touches: two(2000, 2000) }); // 40x the start distance
    const scale = Number(/scale\(([\d.]+)\)/.exec(still.style.transform)?.[1]);
    expect(scale).toBeGreaterThan(6);
    expect(scale).toBeLessThanOrEqual(6.5); // rubber-band only just past the limit
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [] });
    expect(still.style.transform).toContain("scale(6)");
  });

  it("pans a zoomed photo with one finger, bounded by the image edge, and does not page", () => {
    const onIndexChange = vi.fn();
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    const { container } = render(
      <MobileViewer libraryId={1} items={[makeItem("a1", { width: 1000, height: 1000 }), makeItem("a2")]} index={0} onIndexChange={onIndexChange} onClose={() => {}} />,
    );
    const stage = screen.getByTestId("mobile-viewer-stage");
    const still = container.querySelector(".viewer-still") as HTMLElement;
    // Double tap at the centre: 2.5x. Window is 1024x768 so the fit is 768 square.
    fireEvent.touchStart(stage, { touches: [{ clientX: 512, clientY: 384 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 512, clientY: 384 }] });
    fireEvent.touchStart(stage, { touches: [{ clientX: 512, clientY: 384 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 512, clientY: 384 }] });
    expect(still.style.transform).toContain("scale(2.5)");

    drag(stage, [500, 400], [5000, 400], 5000); // far past the edge
    const x = Number(/translate\((-?[\d.]+)px/.exec(still.style.transform)?.[1]);
    // (768 * 2.5 - 1024) / 2 = 448
    expect(x).toBeCloseTo(448);
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it("double tap goes to 2.5x centred on the tap point, and back to fit", () => {
    mockDetail({ a1: makeDetail("a1") });
    const { container } = render(
      <MobileViewer libraryId={1} items={[makeItem("a1", { width: 4000, height: 3000 })]} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const stage = screen.getByTestId("mobile-viewer-stage");
    const still = container.querySelector(".viewer-still") as HTMLElement;
    const tap = () => {
      fireEvent.touchStart(stage, { touches: [{ clientX: 600, clientY: 384 }] });
      fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 600, clientY: 384 }] });
    };
    tap();
    tap();
    expect(still.style.transform).toContain("scale(2.5)");
    tap();
    tap();
    expect(still.style.transform).toBe("translate(0px, 0px) scale(1)");
  });

  it("a pan followed by a quick second touch is not a double tap (#437)", () => {
    mockDetail({ a1: makeDetail("a1") });
    const { container } = render(
      <MobileViewer libraryId={1} items={[makeItem("a1", { width: 4000, height: 3000 })]} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const stage = screen.getByTestId("mobile-viewer-stage");
    const still = container.querySelector(".viewer-still") as HTMLElement;
    // A swipe down that starts and ends near the same spot, then a touch right after.
    fireEvent.touchStart(stage, { touches: [{ clientX: 600, clientY: 384 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 600, clientY: 440 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 600, clientY: 390 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 600, clientY: 390 }] });
    fireEvent.touchStart(stage, { touches: [{ clientX: 600, clientY: 384 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 600, clientY: 384 }] });
    expect(still.style.transform).not.toContain("scale(2.5)");
  });

  it("with reduced motion, gestures work but nothing animates", () => {
    stubMatchMedia(true);
    const onIndexChange = vi.fn();
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    const { container } = render(
      <MobileViewer libraryId={1} items={[makeItem("a1"), makeItem("a2")]} index={0} onIndexChange={onIndexChange} onClose={() => {}} />,
    );
    const stage = screen.getByTestId("mobile-viewer-stage");
    drag(stage, [600, 200], [200, 200], 400);
    expect(onIndexChange).toHaveBeenCalledWith(1); // immediately, no 300 ms wait
    expect((container.querySelector(".mobile-viewer__strip") as HTMLElement).style.transition).toBe("");
  });

  it("does not navigate past the first or last item", () => {
    const items = [makeItem("a1"), makeItem("a2")];
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    const onIndexChange = vi.fn();

    const { rerender } = render(
      <MobileViewer libraryId={1} items={items} index={0} onIndexChange={onIndexChange} onClose={() => {}} />,
    );
    let stage = screen.getByTestId("mobile-viewer-stage");
    drag(stage, [100, 200], [900, 200], 800);
    expect(onIndexChange).not.toHaveBeenCalled();

    rerender(<MobileViewer libraryId={1} items={items} index={1} onIndexChange={onIndexChange} onClose={() => {}} />);
    stage = screen.getByTestId("mobile-viewer-stage");
    drag(stage, [600, 200], [300, 200], 600); // 300 px of a 1024 px window = 29 %, 0.5 px/ms
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it("plays video inline only after the play button is pressed, never from /original before that", () => {
    const items = [makeItem("v1", { is_video: true })];
    mockDetail({ v1: makeDetail("v1", { is_video: true }) });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);

    expect(screen.queryByTestId("viewer-video")).toBeNull();
    const playButton = screen.getByLabelText("Play video");
    expect(playButton.querySelector("img")?.getAttribute("src")).toContain("?size=preview");

    fireEvent.click(playButton);

    const video = screen.getByTestId("viewer-video");
    expect(video.getAttribute("src")).toContain("/original/v1");
  });

  it("plays a Live Photo on press-and-hold using the live-photo route, never the original still", async () => {
    const items = [makeItem("lp1", { is_live_photo: true })];
    mockDetail({ lp1: makeDetail("lp1", { is_live_photo: true }) });

    const { container } = render(
      <MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    await screen.findByLabelText("Share");
    const stage = screen.getByTestId("mobile-viewer-stage");
    const wrap = container.querySelector(".mobile-viewer__media-wrap") as HTMLElement;

    vi.useFakeTimers();
    try {
      // What iOS sends for a finger: a touch pointerdown, then touchstart.
      fireEvent.pointerDown(wrap, { pointerType: "touch" });
      fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });
      expect(screen.queryByTestId("viewer-live-video")).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      const video = screen.getByTestId("viewer-live-video");
      expect(video.getAttribute("src")).toContain("/livephoto/lp1/video");
      expect(video.getAttribute("src")).not.toContain("/original/");
      // The still the finger went down on stays mounted under the video.
      expect(wrap.querySelector("img.viewer-still__main")).not.toBeNull();

      fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 100, clientY: 100 }] });
      expect(screen.queryByTestId("viewer-live-video")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("pages on a swipe across a Live Photo instead of playing it", () => {
    const items = [makeItem("lp1", { is_live_photo: true }), makeItem("a2")];
    mockDetail({ lp1: makeDetail("lp1", { is_live_photo: true }), a2: makeDetail("a2") });
    const onIndexChange = vi.fn();

    const { container } = render(
      <MobileViewer libraryId={1} items={items} index={0} onIndexChange={onIndexChange} onClose={() => {}} />,
    );
    const stage = screen.getByTestId("mobile-viewer-stage");
    const wrap = container.querySelector(".mobile-viewer__media-wrap") as HTMLElement;

    fireEvent.pointerDown(wrap, { pointerType: "touch" });
    expect(screen.queryByTestId("viewer-live-video")).toBeNull();
    drag(stage, [600, 200], [300, 200], 600);
    expect(screen.queryByTestId("viewer-live-video")).toBeNull();
    expect(onIndexChange).toHaveBeenCalledWith(1);
  });

  it("still plays a Live Photo on mouse press in the phone layout", () => {
    const items = [makeItem("lp1", { is_live_photo: true })];
    mockDetail({ lp1: makeDetail("lp1", { is_live_photo: true }) });

    const { container } = render(
      <MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const wrap = container.querySelector(".mobile-viewer__media-wrap") as HTMLElement;

    fireEvent.pointerDown(wrap, { pointerType: "mouse" });
    expect(screen.getByTestId("viewer-live-video").getAttribute("src")).toContain("/livephoto/lp1/video");
    fireEvent.pointerUp(wrap, { pointerType: "mouse" });
    expect(screen.queryByTestId("viewer-live-video")).toBeNull();
  });

  it("has no edit, delete or favorite controls (view-only)", () => {
    const items = [makeItem("a1", { favorite: true })];
    mockDetail({ a1: makeDetail("a1") });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);

    expect(screen.queryByLabelText(/delete|trash|edit/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /favorite/i })).toBeNull();
  });

  it("tapping the top-right More button opens its menu, and Info from it opens the sheet (#485)", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const menu = screen.getByRole("menu", { name: "More" });
    // #507: no Share row (it is in the bottom toolbar). #514: no Copy Photo
    // without clipboard images, no Show rows without context, no Slideshow.
    expect(within(menu).getAllByRole("menuitem").map((row) => row.textContent)).toEqual(["Info", "Copy Link", "Download"]);
    expect(menu).not.toHaveTextContent(/share|slideshow|favorite|hide|album/i);
    fireEvent.click(screen.getByRole("menuitem", { name: "Info" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(await screen.findByTestId("viewer-info-sheet")).toBeInTheDocument();
  });

  describe("••• menu actions (#514)", () => {
    function openMenu(props: Partial<React.ComponentProps<typeof MobileViewer>> = {}, actions = {}) {
      const items = [makeItem("a1")];
      render(
        <ViewerActionsContext.Provider value={actions}>
          <MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} {...props} />
        </ViewerActionsContext.Provider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "More" }));
      return screen.getByRole("menu", { name: "More" });
    }
    const labels = (menu: HTMLElement) => within(menu).getAllByRole("menuitem").map((row) => row.textContent);

    it("Copy Link writes the in-app photo URL", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
      mockDetail({ a1: makeDetail("a1") });
      openMenu();
      fireEvent.click(screen.getByRole("menuitem", { name: "Copy Link" }));
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/library/1/photo/a1`);
      expect(screen.queryByRole("menu")).toBeNull();
    });

    it("hides Copy Link when the library is not shared with anyone else (#552)", () => {
      setSharedLibraries([]);
      mockDetail({ a1: makeDetail("a1") });
      expect(labels(openMenu())).toEqual(["Info", "Download"]);
    });

    it("shows Copy Link again once the library becomes shared, without a reload (#552)", () => {
      setSharedLibraries([]);
      mockDetail({ a1: makeDetail("a1") });
      openMenu();
      expect(screen.queryByRole("menuitem", { name: "Copy Link" })).toBeNull();
      act(() => setSharedLibraries([1]));
      expect(screen.getByRole("menuitem", { name: "Copy Link" })).toBeInTheDocument();
    });

    it("Download Unmodified Original shows for edited items only (#578)", async () => {
      mockDetail({ a1: makeDetail("a1", { has_edited: true }) });
      const menu = openMenu();
      await waitFor(() => expect(labels(menu)).toContain("Download Unmodified Original"));
      cleanup();
      mockDetail({ a1: makeDetail("a1") });
      const plain = openMenu();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(labels(plain)).not.toContain("Download Unmodified Original");
    });

    it("Copy Photo shows only where clipboard images work, and writes a PNG item", async () => {
      mockDetail({ a1: makeDetail("a1") });
      expect(labels(openMenu())).not.toContain("Copy Photo");
      cleanup();
      const write = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("ClipboardItem", class {
        constructor(public data: Record<string, Promise<unknown>>) {
          // The image fetch is not under test here.
          Object.values(data).forEach((promise) => promise.catch(() => {}));
        }
      });
      vi.stubGlobal("navigator", { ...navigator, clipboard: { write } });
      mockDetail({ a1: makeDetail("a1") });
      const menu = openMenu();
      expect(labels(menu)).toEqual(["Info", "Copy Photo", "Copy Link", "Download"]);
      fireEvent.click(screen.getByRole("menuitem", { name: "Copy Photo" }));
      expect(write).toHaveBeenCalledTimes(1);
      expect(Object.keys((write.mock.calls[0][0][0] as { data: object }).data)).toEqual(["image/png"]);
    });

    it("Download hands the photo to the export flow, like the bottom Share", async () => {
      const share = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("navigator", { ...navigator, share, canShare: () => true });
      mockDetail({ a1: makeDetail("a1", { has_edited: true }) });
      const realFetch = global.fetch;
      const requested: string[] = [];
      vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        if (!String(url).includes("/original/")) return (realFetch as typeof fetch)(url, init);
        requested.push(String(url));
        return new Response("x", { headers: { "content-type": "image/jpeg", "content-disposition": 'attachment; filename="IMG_1.jpg"' } });
      }));
      openMenu();
      fireEvent.click(screen.getByRole("menuitem", { name: "Download" }));
      await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
      expect((share.mock.calls[0][0] as { files: File[] }).files).toHaveLength(1);
      expect(requested[0]).toContain("version=edited");
    });

    it("Show in All Photos only appears when opened from another view", () => {
      mockDetail({ a1: makeDetail("a1") });
      const showInLibrary = vi.fn();
      expect(labels(openMenu({}, { showInLibrary }))).not.toContain("Show in All Photos");
      cleanup();
      mockDetail({ a1: makeDetail("a1") });
      openMenu({ fromOtherView: true }, { showInLibrary });
      fireEvent.click(screen.getByRole("menuitem", { name: "Show in All Photos" }));
      expect(showInLibrary).toHaveBeenCalledWith("a1");
    });

    it("Show on Map only appears for a photo with a location", async () => {
      const showOnMap = vi.fn();
      mockDetail({ a1: makeDetail("a1", { latitude: 37.5, longitude: -122.25 }) });
      openMenu({}, { showOnMap });
      await waitFor(() => expect(screen.getByRole("menuitem", { name: "Show on Map" })).toBeInTheDocument());
      fireEvent.click(screen.getByRole("menuitem", { name: "Show on Map" }));
      expect(showOnMap).toHaveBeenCalledWith(37.5, -122.25);
      cleanup();
      mockDetail({ a1: makeDetail("a1") });
      openMenu({}, { showOnMap });
      await screen.findByText("San Francisco", { exact: false }).catch(() => null);
      expect(screen.queryByRole("menuitem", { name: "Show on Map" })).toBeNull();
    });
  });

  it.each(["mouse", "touch", "pen"])("a %s press outside the open More menu closes it and nothing else (#503)", (pointerType) => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("menu", { name: "More" })).toBeInTheDocument();
    const stageClick = vi.fn();
    screen.getByTestId("mobile-viewer").addEventListener("click", stageClick);
    fireEvent.pointerDown(screen.getByTestId("viewer-more-backdrop"), { pointerType });
    expect(screen.queryByRole("menu")).toBeNull();
    // The click that ends the same press is eaten, not delivered underneath.
    fireEvent.click(screen.getByTestId("mobile-viewer"));
    expect(stageClick).not.toHaveBeenCalled();
  });

  it("opens the info sheet with date, camera, people, albums, and location from the detail route", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Info"));

    const sheet = await screen.findByTestId("viewer-info-sheet");
    // The sheet opens before the detail fetch resolves; wait for its content.
    await waitFor(() => expect(sheet).toHaveTextContent("iPhone 15 Pro"));
    expect(sheet).toHaveTextContent("Alex");
    expect(sheet).toHaveTextContent("Trip");
    expect(sheet).toHaveTextContent("San Francisco, CA");
    // iOS shows the file name under the date (#548).
    expect(sheet).toHaveTextContent("a1.jpg");
  });


  it("the info sheet says before download when only a smaller copy is on disk", async () => {
    const items = [makeItem("a1"), makeItem("a2")];
    mockDetail({ a1: makeDetail("a1", { original_available: false }), a2: makeDetail("a2", { original_available: true }) });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Info"));
    const panel = await screen.findByTestId("viewer-info-sheet");
    expect(await screen.findByTestId("original-missing-note")).toHaveTextContent(
      "Only a smaller copy is on this server \u2014 downloads won't be the original.",
    );
    expect(panel).toContainElement(screen.getByTestId("original-missing-note"));

    cleanup();
    render(<MobileViewer libraryId={1} items={[items[1]]} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Info"));
    expect(await screen.findByTestId("viewer-info-sheet")).toHaveTextContent("Alex");
    expect(screen.queryByTestId("original-missing-note")).toBeNull();
  });

  it("shows coordinates, not a looked-up name, for GPS without a place record, and Unknown place for unusable GPS", async () => {
    const items = [makeItem("a1"), makeItem("a2")];
    mockDetail({
      a1: makeDetail("a1", { place: null, place_address: null, place_country_code: null, latitude: 52.2297, longitude: 21.0122 }),
      a2: makeDetail("a2", { place: null, place_address: null, place_country_code: null, latitude: 999, longitude: 0 }),
    });
    const { rerender } = render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Info"));
    const panel = await screen.findByTestId("viewer-info-sheet");
    expect(panel).toHaveTextContent("52.2297° N, 21.0122° E");
    // D41: the title is the date, never the coordinates.
    const title = document.querySelector(".mobile-viewer__title-primary");
    expect(title?.textContent).toMatch(/2024/);
    expect(title?.textContent).not.toContain("52.2297");
    // Line 2 is the time only: no place name, and never the coordinates.
    expect(document.querySelector(".mobile-viewer__title-secondary")?.textContent).toBe("10:00");
    expect(global.fetch).toHaveBeenCalled();
    for (const call of (global.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls) {
      expect(String(call[0])).toMatch(/^\/api\//);
    }
    rerender(<MobileViewer libraryId={1} items={items} index={1} onIndexChange={() => {}} onClose={() => {}} />);
    // The sheet closes on a new photo, and the title is the date now (D41).
    fireEvent.click(screen.getByLabelText("Info"));
    await screen.findAllByText("Unknown place");
  });

  it("opens the info sheet on a swipe up", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    const stage = screen.getByTestId("mobile-viewer-stage");

    drag(stage, [200, 600], [200, 400], 500);

    await screen.findByTestId("viewer-info-sheet");
  });

  it("works at a real 390x844 mobile viewport, not the fixed 800x600 test stub", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    const rectSpy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      width: 390,
      height: 844,
      top: 0,
      left: 0,
      right: 390,
      bottom: 844,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    });

    const items = [makeItem("a1"), makeItem("a2")];
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    const onClose = vi.fn();
    const onIndexChange = vi.fn();

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={onIndexChange} onClose={onClose} />);
    const stage = screen.getByTestId("mobile-viewer-stage");

    // A swipe from near the bottom edge of a 844px-tall screen to a 150px
    // dismiss drag -- exercised with coordinates that only make sense at
    // this viewport, not the test harness's default 800x600 stub.
    drag(stage, [195, 700], [195, 850], 500);
    expect(onClose).toHaveBeenCalled();

    rectSpy.mockRestore();
  });

  it("has no Download control at all, edited or not: the phone viewer is Share only (#507)", async () => {
    for (const has_edited of [true, false]) {
      const items = [makeItem("a1")];
      mockDetail({ a1: makeDetail("a1", { has_edited }) });
      const { unmount } = render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
      await screen.findByLabelText("Share");
      await act(async () => {});
      expect(screen.queryByLabelText(/Download/)).toBeNull();
      unmount();
    }
  });

  it("Share hands the one photo to the share sheet in one tap, as JPEG under Automatic", async () => {
    const items = [makeItem("a1")];
    const base = mockDetail({ a1: makeDetail("a1", { has_edited: false }) });
    void base;
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, share, canShare: () => true });
    const realFetch = global.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) =>
      String(url).includes("/original/") ? new Response("x", { headers: { "content-type": "image/jpeg", "content-disposition": 'attachment; filename="IMG_1.jpg"' } }) : (realFetch as typeof fetch)(url, init),
    ));
    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(await screen.findByLabelText("Share"));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0][0].files).toHaveLength(1);
    // #534: only the "Done" confirmation, no progress HUD.
    expect(screen.getByTestId("transfer-hud")).toHaveAttribute("data-phase", "notice");
  });

  it("press-and-hold shows the unedited original while held, and reverts on release", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1", { has_edited: true }) });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    await screen.findByLabelText("Share");
    await act(async () => {});
    const stage = screen.getByTestId("mobile-viewer-stage");
    const media = () => stage.querySelector("img") as HTMLImageElement;

    vi.useFakeTimers();
    try {
      fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(media().src).toContain("/original/a1");
      expect(media().src).not.toContain("version=edited");
      expect(screen.getByTestId("mobile-viewer-original-badge")).toBeTruthy();

      fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 100, clientY: 100 }] });
      expect(screen.queryByTestId("mobile-viewer-original-badge")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("never arms the press-and-hold preview for a photo that was never edited", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1", { has_edited: false }) });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    await screen.findByLabelText("Share");
    const stage = screen.getByTestId("mobile-viewer-stage");

    vi.useFakeTimers();
    try {
      fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(screen.queryByTestId("mobile-viewer-original-badge")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("loads full quality automatically once the preview has rendered, without requiring zoom", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    const stage = screen.getByTestId("mobile-viewer-stage");
    const media = () => stage.querySelector("img") as HTMLImageElement;
    expect(media().src).toContain("?size=preview");

    fireEvent.load(media());

    await waitFor(() => expect(media().src).toContain("/original/a1"));
  });

  it("skips the automatic full-quality load when the browser's data saver is on", async () => {
    Object.defineProperty(window.navigator, "connection", { configurable: true, value: { saveData: true } });
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    const stage = screen.getByTestId("mobile-viewer-stage");
    const media = () => stage.querySelector("img") as HTMLImageElement;

    fireEvent.load(media());
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(media().src).toContain("?size=preview");
    expect(media().src).not.toContain("/original/");
  });

  it("still loads full quality on zoom even when the browser's data saver is on", async () => {
    Object.defineProperty(window.navigator, "connection", { configurable: true, value: { saveData: true } });
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    const stage = screen.getByTestId("mobile-viewer-stage");
    const media = () => stage.querySelector("img") as HTMLImageElement;

    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });

    await waitFor(() => expect(media().src).toContain("/original/a1"));
  });

  it("never requests the unedited original for the automatic full-quality load of an edited photo", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1", { has_edited: true }) });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    const stage = screen.getByTestId("mobile-viewer-stage");
    const media = () => stage.querySelector("img") as HTMLImageElement;

    // Fire the preview's onLoad before the asset detail (has_edited) fetch
    // has resolved -- the race this fix closes. The automatic load must
    // wait for has_edited rather than briefly requesting plain `/original`.
    fireEvent.load(media());
    expect(media().src).toContain("?size=preview");

    await waitFor(() => expect(media().src).toContain("/original/a1"));
    expect(media().src).toContain("version=edited");
  });

  it("disables drag and the iOS press-and-hold callout on the viewer image", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    await screen.findByLabelText("Share");
    const stage = screen.getByTestId("mobile-viewer-stage");
    const media = stage.querySelector("img") as HTMLImageElement;
    expect(media.draggable).toBe(false);
  });
});

describe("MobileViewer Info layout (#548b, #112, #586)", () => {
  const css = () => readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
  it("the sheet and photo move by transform from --info-p only, with a measured resting box", () => {
    const sheet = /^\.mobile-viewer__info-sheet \{([^}]*)\}/m.exec(css())?.[1] ?? "";
    expect(sheet).toMatch(/background:\s*var\(--surface-sheet\)\s*;/);
    expect(sheet).not.toMatch(/rgba/);
    // Opaque in both appearances (#112, #586): hex in light, black in dark (as on main).
    const tokens = readFileSync(join(__dirname, "..", "tokens.css"), "utf-8");
    expect(tokens).toMatch(/--surface-sheet:\s*#[0-9a-f]{3,6}\s*;/i);
    expect(tokens).toMatch(/--surface-black:\s*#[0-9a-f]{3,6}\s*;/i);
    expect(tokens).toMatch(/--surface-sheet:\s*var\(--surface-black\)\s*;/);
    expect(sheet).toMatch(/transform:\s*translateY\(calc\(\(1 - var\(--info-p/);
    expect(sheet).toMatch(/touch-action:\s*pan-y/);
    expect(sheet).toMatch(/overscroll-behavior:\s*contain/);
    expect(css()).toMatch(/\.mobile-viewer\.has-info \.mobile-viewer__stage \{[^}]*transform: translateY\(calc[^}]*scale\(calc/);
    // #594: no dark backdrop while Info is open; the photo covers the area instead.
    expect(css()).not.toMatch(/\.mobile-viewer\.has-info \{[^}]*background-color/);
    expect(css()).not.toMatch(/info-sheet-close/);
    expect(css()).not.toMatch(/@keyframes info-(photo|cards)-in/);
  });

  it("has no close button; the photo shrinks (is-info-open) and Info again, a tap on the photo, or a swipe down closes", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });
    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    const root = screen.getByTestId("mobile-viewer");
    const stage = screen.getByTestId("mobile-viewer-stage");
    fireEvent.click(screen.getByLabelText("Info"));
    await screen.findByTestId("viewer-info-sheet");
    expect(root).toHaveClass("is-info-open");
    expect(screen.queryByLabelText("Close info")).toBeNull();
    // The cards come after the photo in the same container.
    expect(stage.compareDocumentPosition(screen.getByTestId("viewer-info-sheet")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Info"));
    expect(screen.queryByTestId("viewer-info-sheet")).toBeNull();
    expect(root).not.toHaveClass("is-info-open");
    expect(root).not.toHaveClass("has-info");

    fireEvent.click(screen.getByLabelText("Info"));
    await screen.findByTestId("viewer-info-sheet");
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 200, clientY: 100 }] });
    expect(screen.queryByTestId("viewer-info-sheet")).toBeNull();

    fireEvent.click(screen.getByLabelText("Info"));
    await screen.findByTestId("viewer-info-sheet");
    drag(stage, [200, 100], [200, 400], 500);
    expect(screen.queryByTestId("viewer-info-sheet")).toBeNull();
    // Swipe down closed Info only; the viewer is still there.
    expect(screen.getByTestId("mobile-viewer")).toBeInTheDocument();
  });
});

describe("MobileViewer Info swipe down (#595)", () => {
  async function openInfo() {
    mockDetail({ a1: makeDetail("a1") });
    render(<MobileViewer libraryId={1} items={[makeItem("a1")]} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Info"));
    await screen.findByTestId("viewer-info-sheet");
    return screen.getByTestId("mobile-viewer");
  }

  it("a swipe down on the photo follows the finger, and a short slow pull springs back open", async () => {
    const root = await openInfo();
    const stage = screen.getByTestId("mobile-viewer-stage");
    const now = vi.spyOn(Date, "now").mockImplementation(() => 1_000_000);
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 200, clientY: 160 }] });
    const p = Number(root.style.getPropertyValue("--info-p"));
    expect(p).toBeLessThan(1);
    expect(p).toBeGreaterThan(0.5);
    now.mockImplementation(() => 1_001_000);
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 200, clientY: 160 }] });
    now.mockRestore();
    expect(screen.getByTestId("viewer-info-sheet")).toBeInTheDocument();
    expect(root).toHaveClass("is-info-open");
  });

  it("a swipe down that starts beside or above the shrunken photo closes Info too", async () => {
    const root = await openInfo();
    drag(screen.getByTestId("viewer-info-catcher"), [200, 20], [200, 400], 500);
    expect(screen.queryByTestId("viewer-info-sheet")).toBeNull();
    expect(screen.queryByTestId("viewer-info-catcher")).toBeNull();
    expect(root).not.toHaveClass("is-info-open");
    expect(screen.getByTestId("mobile-viewer")).toBeInTheDocument();
  });

  it("a tap on that area puts the photo back, and a swipe up there does not close anything", async () => {
    await openInfo();
    drag(screen.getByTestId("viewer-info-catcher"), [200, 300], [200, 100], 500);
    expect(screen.getByTestId("viewer-info-sheet")).toBeInTheDocument();
    const catcher = screen.getByTestId("viewer-info-catcher");
    fireEvent.touchStart(catcher, { touches: [{ clientX: 200, clientY: 20 }] });
    fireEvent.touchEnd(catcher, { touches: [], changedTouches: [{ clientX: 200, clientY: 20 }] });
    expect(screen.queryByTestId("viewer-info-sheet")).toBeNull();
  });

  it("the catcher exists only while Info is mounted, so closed-Info swipes still dismiss the viewer", () => {
    mockDetail({ a1: makeDetail("a1") });
    render(<MobileViewer libraryId={1} items={[makeItem("a1")]} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    expect(screen.queryByTestId("viewer-info-catcher")).toBeNull();
  });
});

describe("MobileViewer chrome (#211, #111, #131)", () => {
  const noop = () => {};
  const tapAt = (stage: HTMLElement, x = 200, y = 300, target: HTMLElement = stage) => {
    fireEvent.touchStart(target, { touches: [{ clientX: x, clientY: y }] });
    fireEvent.touchEnd(target, { touches: [], changedTouches: [{ clientX: x, clientY: y }] });
  };
  const root = () => screen.getByTestId("mobile-viewer");
  const setup = (overrides: Partial<AssetListItem> = {}, detail: Partial<AssetDetailResponse> = {}) => {
    mockDetail({ a1: makeDetail("a1", detail) });
    render(<MobileViewer libraryId={1} items={[makeItem("a1", overrides)]} index={0} onIndexChange={noop} onClose={noop} />);
    return screen.getByTestId("mobile-viewer-stage");
  };

  afterEach(() => vi.useRealTimers());

  it("a single tap toggles all the chrome, after the double-tap window", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const stage = setup();
    expect(root().className).not.toContain("is-chrome-hidden");
    tapAt(stage);
    expect(root().className).not.toContain("is-chrome-hidden");
    act(() => void vi.advanceTimersByTime(299));
    expect(root().className).not.toContain("is-chrome-hidden");
    act(() => void vi.advanceTimersByTime(1));
    expect(root().className).toContain("is-chrome-hidden");
    tapAt(stage);
    act(() => void vi.advanceTimersByTime(300));
    expect(root().className).not.toContain("is-chrome-hidden");
  });

  it("a double tap zooms and does not toggle the chrome", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const stage = setup({ width: 4000, height: 3000 });
    tapAt(stage);
    tapAt(stage);
    act(() => void vi.advanceTimersByTime(1000));
    expect(root().className).not.toContain("is-chrome-hidden");
    expect(document.querySelector<HTMLElement>(".viewer-still")?.style.transform).toContain("scale(2.5)");
  });

  it("a drag, a swipe up and a pinch do not toggle the chrome", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const stage = setup();
    drag(stage, [200, 300], [200, 360], 100);
    drag(stage, [200, 600], [200, 400], 500);
    drag(stage, [300, 300], [150, 300], 100);
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 300 }, { clientX: 200, clientY: 300 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [] });
    act(() => void vi.advanceTimersByTime(1000));
    expect(root().className).not.toContain("is-chrome-hidden");
  });

  it("a tap that turns into a drag inside the double-tap window cancels the toggle", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const stage = setup();
    tapAt(stage, 200, 300);
    drag(stage, [400, 300], [250, 300], 100);
    act(() => void vi.advanceTimersByTime(1000));
    expect(root().className).not.toContain("is-chrome-hidden");
  });

  it("a tap on a control inside the stage (the video Play button) does not toggle", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const stage = setup({ is_video: true }, { is_video: true });
    tapAt(stage, 200, 300, screen.getByLabelText("Play video"));
    act(() => void vi.advanceTimersByTime(1000));
    expect(root().className).not.toContain("is-chrome-hidden");
  });

  it("hides the bars 2.5 s after video playback starts and brings them back on pause or tap", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const stage = setup({ is_video: true }, { is_video: true });
    fireEvent.click(screen.getByLabelText("Play video"));
    const video = screen.getByTestId("viewer-video");
    fireEvent.play(video);
    act(() => void vi.advanceTimersByTime(2499));
    expect(root().className).not.toContain("is-chrome-hidden");
    act(() => void vi.advanceTimersByTime(1));
    expect(root().className).toContain("is-chrome-hidden");
    // A tap on the video brings them back (and the timer starts over).
    tapAt(stage, 200, 300, video);
    act(() => void vi.advanceTimersByTime(300));
    expect(root().className).not.toContain("is-chrome-hidden");
    act(() => void vi.advanceTimersByTime(2500));
    expect(root().className).toContain("is-chrome-hidden");
    fireEvent.pause(video);
    expect(root().className).not.toContain("is-chrome-hidden");
    act(() => void vi.advanceTimersByTime(10_000));
    expect(root().className).not.toContain("is-chrome-hidden");
  });

  it("never auto-hides for a still", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    setup();
    act(() => void vi.advanceTimersByTime(10_000));
    expect(root().className).not.toContain("is-chrome-hidden");
  });

  it("two-line title with a place: place, then \"date  time\" (iOS Photos)", async () => {
    const day = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const today = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T14:07:00`;
    setup({}, { date_created: today, place_address: null, place: "Kraków" });
    await waitFor(() => expect(document.querySelector(".mobile-viewer__title-primary")?.textContent).toBe("Kraków"));
    expect(document.querySelector(".mobile-viewer__title-secondary")?.textContent).toBe("Today  14:07");
    expect(document.querySelector('[data-testid="mobile-viewer"]')?.textContent).not.toMatch(/ of \d/);
  });

  it("two-line title without a place: date, then the time", async () => {
    const day = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const today = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T14:07:00`;
    setup({}, { date_created: today, place_address: null, place: null });
    await waitFor(() => expect(document.querySelector(".mobile-viewer__title-primary")?.textContent).toBe("Today"));
    expect(document.querySelector(".mobile-viewer__title-secondary")?.textContent).toBe("14:07");
  });

  it("top buttons are 44pt and bottom buttons 48pt circles at the iOS positions (#616)", () => {
    const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
    const phone = readFileSync(join(__dirname, "..", "phone27.css"), "utf-8");
    const block = (selector: string) => {
      const start = css.indexOf(`\n${selector} {`);
      expect(start, selector).toBeGreaterThan(-1);
      return css.slice(start, css.indexOf("}", start));
    };
    const size = (b: string) => [/width:\s*(\d+)px/.exec(b)?.[1], /height:\s*(\d+)px/.exec(b)?.[1]].map(Number);
    expect(size(block(".mobile-viewer__icon-button"))).toEqual([44, 44]);
    expect(size(block(".mobile-viewer__bar-button"))).toEqual([48, 48]);
    expect(block(".mobile-viewer__icon-row")).toContain("padding: 0 28px");
    expect(phone).toMatch(/display-mode: standalone\) \{\s*\.shell--mobile \.mobile-viewer__topbar \{\s*padding-top: var\(--safe-top\)/);
  });

  it("no rule makes the top buttons dead while a closed Info sheet is still mounted (#616)", () => {
    const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8").replace(/\/\*[\s\S]*?\*\//g, "");
    const dead = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, sel, body]) => sel.includes("has-info") && /topbar|filmstrip/.test(sel) && /pointer-events:\s*none/.test(body))
      .map(([, sel]) => sel.trim());
    expect(dead).toEqual([]);
    expect(css).toMatch(/\.mobile-viewer__topbar > button,[^{}]*\{\s*pointer-events: auto;/);
  });

  it("styles the bottom buttons as the shared glass buttons without duplicating the glass CSS (#394)", async () => {
    setup({ favorite: true }, { has_edited: true });
    await screen.findByLabelText("Share");
    const share = screen.getByLabelText("Share");
    expect(share.className).toContain("mobile-library__glass-button");
    expect(share.className).toContain("mobile-viewer__bar-button");
    const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
    const start = css.indexOf("\n.mobile-viewer__bar-button {");
    expect(css.slice(start, css.indexOf("}", start))).not.toMatch(/background|backdrop-filter/);
  });

  it("the bar is only Share, left, and Info, right (#616; no Download, #507)", async () => {
    setup({}, { has_edited: true });
    await screen.findByLabelText("Share");
    const row = [...document.querySelector(".mobile-viewer__icon-row")!.children];
    expect(row.map((c) => c.getAttribute("aria-label"))).toEqual(["Share", "Info"]);
    for (const button of row) expect(button.className).toBe("mobile-library__glass-button mobile-viewer__bar-button");
  });

  it("a favorite shows a read-only filled heart between Share and Info (#616)", () => {
    setup({ favorite: true });
    const row = [...document.querySelector(".mobile-viewer__icon-row")!.children];
    expect(row.map((c) => c.getAttribute("aria-label"))).toEqual(["Share", "Favorite", "Info"]);
    const heart = screen.getByRole("img", { name: "Favorite" });
    expect(heart).toHaveClass("mobile-library__glass-button", "mobile-viewer__bar-button");
    expect(heart.tagName).toBe("SPAN");
    expect(heart).not.toHaveAttribute("tabindex");
    expect(heart.querySelector("path")).toHaveAttribute("fill", "currentColor");
    const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
    expect(css).toMatch(/\n\.mobile-viewer__favorite \{\s*pointer-events: none;/);
  });

  it("the heart follows the current photo (#616)", () => {
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    const items = [makeItem("a1", { favorite: true }), makeItem("a2")];
    const viewer = (index: number) => <MobileViewer libraryId={1} items={items} index={index} onIndexChange={noop} onClose={noop} />;
    const { rerender } = render(viewer(0));
    expect(screen.getByLabelText("Favorite")).toBeInTheDocument();
    rerender(viewer(1));
    expect(screen.queryByLabelText("Favorite")).toBeNull();
    rerender(viewer(0));
    expect(screen.getByLabelText("Favorite")).toBeInTheDocument();
  });

  it("the heart hides with the bar in the photo-only state (#616)", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const stage = setup({ favorite: true });
    tapAt(stage);
    act(() => void vi.advanceTimersByTime(300));
    expect(root()).toHaveClass("is-chrome-hidden");
    expect(screen.getByLabelText("Favorite").closest(".mobile-viewer__bottombar")).not.toBeNull();
    const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
    expect(css).toMatch(/\.mobile-viewer\.is-chrome-hidden \.mobile-viewer__bottombar \{\s*opacity: 0;\s*visibility: hidden;/);
  });

  it("the title is a glass capsule; the photo fills the screen under the bars (#616)", () => {
    const phone = readFileSync(join(__dirname, "..", "phone27.css"), "utf-8");
    const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
    const title = /\.shell--mobile \.mobile-viewer__title \{([^}]*)\}/.exec(phone)?.[1] ?? "";
    expect(title).toContain("background: var(--glass-button)");
    expect(title).toContain("border-radius: var(--radius-pill)");
    expect(title).toContain("var(--shadow-glass)");
    expect(phone).toMatch(/\.shell--mobile \.mobile-viewer__bar-button \{[^}]*backdrop-filter: var\(--blur-glass\)/);
    expect(css).toMatch(/\n\.mobile-viewer__stage \{\s*position: absolute;\s*inset: 0;/);
  });

  it("the filmstrip sits directly above the bottom toolbar, inside one bar with no material behind it (#616)", () => {
    setup();
    const bar = document.querySelector(".mobile-viewer__bottombar") as HTMLElement;
    expect(document.querySelector(".mobile-viewer__bar-bg")).toBeNull();
    expect([...bar.children].map((c) => c.className.split(" ")[0])).toEqual([
      "mobile-viewer__filmstrip",
      "mobile-viewer__icon-row",
    ]);
  });

  // #416: the mobile title is never empty on any commit while stepping.
  it("never renders an empty title on any commit while stepping (#416)", async () => {
    const same = "2024-05-10T10:00:00";
    const items = [makeItem("b1"), makeItem("b2"), makeItem("b3", { date: null }), makeItem("b4")];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const id = url.match(/assets\/([^/?]+)$/)?.[1] ?? "";
        if (id === "b3") return new Response("{}", { status: 500 });
        await new Promise((resolve) => setTimeout(resolve, id === "b2" ? 30 : 5));
        return new Response(JSON.stringify(makeDetail(id, { place: "", date_created: same })), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
    const seen: string[] = [];
    const record = () => {
      const primary = document.querySelector(".mobile-viewer__title-primary");
      seen.push(primary?.textContent ?? "");
    };
    const view = (index: number) => (
      <Profiler id="v" onRender={record}>
        <MobileViewer libraryId={1} items={items} index={index} onIndexChange={() => {}} onClose={() => {}} />
      </Profiler>
    );
    const { rerender } = render(view(0));
    for (const index of [1, 2, 3, 2, 1, 0]) {
      rerender(view(index));
      await new Promise((resolve) => setTimeout(resolve, 8));
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
    record();
    expect(seen.length).toBeGreaterThan(6);
    // The very first commit may precede the first mount of the title; after
    // that, never empty.
    expect(seen.slice(1).filter((text) => text.trim() === "")).toEqual([]);
  });
});

describe("MobileViewer Info sheet drag (#548a)", () => {
  const items = [makeItem("a1")];
  const setup = () => {
    mockDetail({ a1: makeDetail("a1") });
    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    return { root: screen.getByTestId("mobile-viewer"), stage: screen.getByTestId("mobile-viewer-stage") };
  };

  it("follows the finger: --info-p tracks the swipe up before release", () => {
    const { root, stage } = setup();
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 700 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 200, clientY: 600 }] });
    const p1 = Number(root.style.getPropertyValue("--info-p"));
    fireEvent.touchMove(stage, { touches: [{ clientX: 200, clientY: 500 }] });
    const p2 = Number(root.style.getPropertyValue("--info-p"));
    expect(p1).toBeGreaterThan(0);
    expect(p2).toBeGreaterThan(p1);
    expect(root).toHaveAttribute("data-info-motion", "drag");
    expect(screen.getByTestId("viewer-info-sheet")).toBeInTheDocument();
  });

  it("a short slow swipe up springs back closed; a flick opens", async () => {
    stubMatchMedia(false);
    const { root, stage } = setup();
    drag(stage, [200, 600], [200, 560], 800);
    await waitFor(() => expect(screen.queryByTestId("viewer-info-sheet")).toBeNull());
    expect(root.style.getPropertyValue("--info-p")).toBe("0");
    drag(stage, [200, 600], [200, 560], 40);
    await screen.findByTestId("viewer-info-sheet");
    expect(root.style.getPropertyValue("--info-p")).toBe("1");
    vi.unstubAllGlobals();
  });

  it("closing animates: the sheet stays mounted while it slides down, then unmounts", async () => {
    stubMatchMedia(false);
    setup();
    fireEvent.click(screen.getByLabelText("Info"));
    await screen.findByTestId("viewer-info-sheet");
    await waitFor(() => expect(screen.getByTestId("mobile-viewer").style.getPropertyValue("--info-p")).toBe("1"));
    fireEvent.click(screen.getByLabelText("Info"));
    const root = screen.getByTestId("mobile-viewer");
    expect(screen.getByTestId("viewer-info-sheet")).toBeInTheDocument();
    expect(root).toHaveAttribute("data-info-motion", "settle");
    expect(root.style.getPropertyValue("--info-p")).toBe("0");
    await waitFor(() => expect(screen.queryByTestId("viewer-info-sheet")).toBeNull());
    vi.unstubAllGlobals();
  });

  it("a pull down on the cards at scrollTop 0 drags the sheet; scrolled cards just scroll", async () => {
    const { root } = setup();
    fireEvent.click(screen.getByLabelText("Info"));
    const sheet = await screen.findByTestId("viewer-info-sheet");
    await waitFor(() => expect(root.style.getPropertyValue("--info-p")).toBe("1"));
    sheet.scrollTop = 40;
    fireEvent.touchStart(sheet, { touches: [{ clientX: 200, clientY: 400 }] });
    fireEvent.touchMove(sheet, { touches: [{ clientX: 200, clientY: 500 }] });
    expect(root.style.getPropertyValue("--info-p")).toBe("1");
    fireEvent.touchEnd(sheet, { touches: [] });
    sheet.scrollTop = 0;
    fireEvent.touchStart(sheet, { touches: [{ clientX: 200, clientY: 400 }] });
    fireEvent.touchMove(sheet, { touches: [{ clientX: 200, clientY: 500 }] });
    expect(Number(root.style.getPropertyValue("--info-p"))).toBeLessThan(1);
    expect(root).toHaveAttribute("data-info-motion", "drag");
  });
});

describe("MobileViewer photo-only state and zoomed close (#616)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.stubGlobal("innerWidth", 1024);
    vi.stubGlobal("innerHeight", 768);
  });
  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.classList.remove("is-immersive");
  });

  type XY = [number, number];
  const touches = (...points: XY[]) => ({ touches: points.map(([clientX, clientY]) => ({ clientX, clientY })) });
  const hidden = () => screen.getByTestId("mobile-viewer").className.includes("is-chrome-hidden");
  const still = () => document.querySelector(".viewer-still") as HTMLElement;
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  function setup(overrides: Partial<AssetListItem> = {}) {
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2"), a3: makeDetail("a3") });
    const onClose = vi.fn();
    const onIndexChange = vi.fn();
    const items = [makeItem("a1", { width: 1000, height: 1000, ...overrides }), makeItem("a2"), makeItem("a3")];
    render(<MobileViewer libraryId={1} items={items} index={0} onIndexChange={onIndexChange} onClose={onClose} />);
    return { stage: screen.getByTestId("mobile-viewer-stage"), onClose, onIndexChange };
  }
  // Window 1024 x 768: fit is 768 square; 2x draws 1536, so the pan bounds are 256 / 384.
  function pinchTo2x(stage: HTMLElement) {
    fireEvent.touchStart(stage, touches([462, 384], [562, 384]));
    fireEvent.touchMove(stage, touches([412, 384], [612, 384]));
    fireEvent.touchEnd(stage, touches());
  }
  const tap = (stage: HTMLElement) => {
    fireEvent.touchStart(stage, touches([300, 300]));
    fireEvent.touchEnd(stage, touches());
    wait(300);
  };

  it("zooming in by pinch hides the chrome; a tap while zoomed brings it back and keeps the zoom", () => {
    const { stage } = setup();
    pinchTo2x(stage);
    expect(hidden()).toBe(true);
    expect(document.documentElement.classList.contains("is-immersive")).toBe(true);
    wait(400);
    tap(stage);
    expect(hidden()).toBe(false);
    expect(document.documentElement.classList.contains("is-immersive")).toBe(false);
    expect(still().style.transform).toContain("scale(2)");
    tap(stage);
    expect(hidden()).toBe(true);
  });

  it("pinching in does not hide the chrome", () => {
    const { stage } = setup();
    fireEvent.touchStart(stage, touches([400, 384], [600, 384]));
    fireEvent.touchMove(stage, touches([450, 384], [550, 384]));
    expect(still().style.transform).toContain("scale(0.5)");
    fireEvent.touchEnd(stage, touches());
    expect(still().style.transform).toBe("translate(0px, 0px) scale(1)");
    expect(hidden()).toBe(false);
  });

  it("fingers lifting one after the other is not a tap, and the photo stays put under the last one", () => {
    const { stage } = setup();
    fireEvent.touchStart(stage, touches([462, 384], [562, 384]));
    fireEvent.touchMove(stage, touches([312, 484], [712, 484]));
    const before = still().style.transform;
    fireEvent.touchEnd(stage, touches([712, 484]));
    fireEvent.touchMove(stage, touches([712, 484]));
    expect(still().style.transform).toBe(before);
    expect(still().style.transition).toBe("");
    fireEvent.touchEnd(stage, touches());
    wait(1000);
    expect(hidden()).toBe(true);
  });

  it("a second finger takes over a started swipe without a jump", () => {
    const { stage } = setup();
    fireEvent.touchStart(stage, touches([500, 384]));
    fireEvent.touchMove(stage, touches([470, 384]));
    fireEvent.touchStart(stage, touches([470, 384], [570, 384]));
    expect((document.querySelector(".mobile-viewer__strip") as HTMLElement).style.transform).toContain("+ 0px");
    expect(still().style.transform).toBe("translate(-30px, 0px) scale(1)");
  });

  it("a swipe during the page settle lands that page at once instead of being ignored", () => {
    stubMatchMedia(false);
    const { stage, onIndexChange } = setup();
    drag(stage, [600, 200], [300, 200], 200);
    expect(onIndexChange).not.toHaveBeenCalled();
    fireEvent.touchStart(stage, touches([600, 200]));
    expect(onIndexChange).toHaveBeenCalledTimes(1);
    wait(1000);
    expect(onIndexChange).toHaveBeenCalledTimes(1);
  });

  it("the photo-only state stays black while dragging down to close", () => {
    const { stage, onClose } = setup();
    tap(stage);
    fireEvent.touchStart(stage, touches([300, 200]));
    fireEvent.touchMove(stage, touches([300, 260]));
    expect(screen.getByTestId("mobile-viewer").style.backgroundColor).toContain("--color-black");
    fireEvent.touchMove(stage, touches([300, 340]));
    fireEvent.touchEnd(stage, touches());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe("drag down while zoomed", () => {
    // Moves in steps, like a finger, then holds so release velocity is 0.
    function pull(stage: HTMLElement, dx: number, dy: number) {
      fireEvent.touchStart(stage, touches([400, 100]));
      for (let i = 1; i <= 20; i++) {
        wait(16);
        fireEvent.touchMove(stage, touches([400 + (dx * i) / 20, 100 + (dy * i) / 20]));
      }
      wait(200);
      fireEvent.touchMove(stage, touches([400 + dx, 100 + dy]));
    }
    const release = (stage: HTMLElement) => fireEvent.touchEnd(stage, touches());

    it("only pans until the edge, and a bit past it still springs back", () => {
      const { stage, onClose } = setup();
      pinchTo2x(stage);
      pull(stage, 0, 300);
      expect(still().style.transform).toContain("translate(0px, 300px)");
      release(stage);
      pull(stage, 0, 120); // 84 px to the edge, 36 px past it
      expect(stage.style.transform).toBe("");
      release(stage);
      expect(still().style.transform).toBe("translate(0px, 384px) scale(2)");
      expect(onClose).not.toHaveBeenCalled();
    });

    it("closes once pulled past the edge, the extra slack and the close distance", () => {
      const { stage, onClose } = setup();
      pinchTo2x(stage);
      pull(stage, 0, 384 + 48 + 130);
      expect(stage.style.transform).toMatch(/^translate\(0px, \d/);
      release(stage);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("pulling back up hands the finger back to the pan", () => {
      const { stage, onClose } = setup();
      pinchTo2x(stage);
      pull(stage, 0, 560);
      fireEvent.touchMove(stage, touches([400, 300]));
      expect(stage.style.transform).toBe("");
      expect(still().style.transform).toContain("translate(0px, 200px)");
      release(stage);
      expect(onClose).not.toHaveBeenCalled();
    });

    it("a mostly sideways pan never closes", () => {
      const { stage, onClose } = setup();
      pinchTo2x(stage);
      pull(stage, 620, 600);
      release(stage);
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});

describe("MobileViewer interrupted gestures (#616)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    stubMatchMedia(false);
  });
  afterEach(() => vi.useRealTimers());

  const REST = "translateX(calc(-100% - 16px + 0px))";
  const strip = () => (document.querySelector(".mobile-viewer__strip") as HTMLElement).style;
  const root = () => screen.getByTestId("mobile-viewer");
  const touch = (x: number, y: number) => ({ touches: [{ clientX: x, clientY: y }] });
  function setup() {
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2"), a3: makeDetail("a3") });
    const onIndexChange = vi.fn();
    const onClose = vi.fn();
    const items = [makeItem("a1"), makeItem("a2"), makeItem("a3")];
    render(<MobileViewer libraryId={1} items={items} index={1} onIndexChange={onIndexChange} onClose={onClose} />);
    return { stage: screen.getByTestId("mobile-viewer-stage"), onIndexChange, onClose };
  }
  function halfSwipe(stage: HTMLElement) {
    fireEvent.touchStart(stage, touch(600, 300));
    fireEvent.touchMove(stage, touch(480, 300));
    expect(strip().transform).not.toBe(REST);
  }

  it.each<[string, (stage: HTMLElement) => void]>([
    ["touchcancel", (stage) => fireEvent.touchCancel(stage, { touches: [] })],
    ["pointercancel", (stage) => fireEvent.pointerCancel(stage)],
    ["visibilitychange", () => fireEvent(document, new Event("visibilitychange"))],
    ["pageshow", () => fireEvent(window, new Event("pageshow"))],
    ["resize", () => fireEvent(window, new Event("resize"))],
  ])("%s puts a half-swiped strip back on the current photo, at once", (_name, interrupt) => {
    const { stage, onIndexChange } = setup();
    halfSwipe(stage);
    interrupt(stage);
    expect(strip().transform).toBe(REST);
    expect(strip().transition).toBe("");
    // The rest of the abandoned touch moves nothing.
    fireEvent.touchMove(stage, touch(300, 300));
    fireEvent.touchEnd(stage, { touches: [] });
    expect(strip().transform).toBe(REST);
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it("leaving during the page settle lands that page, once", () => {
    const { stage, onIndexChange } = setup();
    drag(stage, [600, 300], [300, 300], 200);
    expect(onIndexChange).not.toHaveBeenCalled();
    fireEvent(document, new Event("visibilitychange"));
    expect(onIndexChange).toHaveBeenCalledExactlyOnceWith(2);
    expect(strip().transform).toBe(REST);
    act(() => void vi.advanceTimersByTime(1000));
    expect(onIndexChange).toHaveBeenCalledTimes(1);
  });

  it("a cancelled swipe up (going to the Home Screen) unmounts the Info sheet and leaves the top buttons working", () => {
    const { stage, onClose } = setup();
    fireEvent.touchStart(stage, touch(300, 700));
    fireEvent.touchMove(stage, touch(300, 680));
    expect(root().className).toContain("has-info");
    fireEvent.touchCancel(stage, { touches: [] });
    act(() => void vi.advanceTimersByTime(400));
    expect(root().className).not.toContain("has-info");
    expect(root()).not.toHaveAttribute("data-info-motion");
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("menu", { name: "More" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    act(() => void vi.advanceTimersByTime(1000));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a cancelled close drag puts the photo back", () => {
    const { stage, onClose } = setup();
    fireEvent.touchStart(stage, touch(300, 200));
    fireEvent.touchMove(stage, touch(300, 360));
    expect(stage.style.transform).not.toBe("");
    fireEvent.touchCancel(stage, { touches: [] });
    expect(stage.style.transform).toBe("");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("coming back keeps the zoom", () => {
    const { stage } = setup();
    const still = () => (document.querySelector(".viewer-still") as HTMLElement).style.transform;
    fireEvent.touchStart(stage, { touches: [{ clientX: 462, clientY: 384 }, { clientX: 562, clientY: 384 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 412, clientY: 384 }, { clientX: 612, clientY: 384 }] });
    fireEvent.touchEnd(stage, { touches: [] });
    expect(still()).toContain("scale(2)");
    fireEvent(document, new Event("visibilitychange"));
    expect(still()).toContain("scale(2)");
  });
});
