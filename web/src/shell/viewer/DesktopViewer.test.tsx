import { readFileSync } from "node:fs";
import { Profiler } from "react";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssetDetailResponse, AssetListItem } from "../../api";
import { mockFetch } from "../../testHelpers";
import DesktopViewer from "./DesktopViewer";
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
    original_filesize: 2_400_000,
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
});

function mockDetail(details: Record<string, AssetDetailResponse>) {
  return mockFetch((url) => {
    const match = url.match(/^\/api\/libraries\/1\/assets\/([^/?]+)$/);
    if (match && details[match[1]]) return details[match[1]];
    throw new Error(`unexpected request: ${url}`);
  });
}

// #552: Copy Link shows only for a shared library; most tests want it on.
beforeEach(() => setSharedLibraries([1]));

describe("DesktopViewer", () => {
  it("shows the preview thumb first and requests the original only after a double-click zoom", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    const { container } = render(
      <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const media = () => container.querySelector(".desktop-viewer__media") as HTMLImageElement;
    expect(media().src).toContain("/thumb/a1?size=preview");
    expect(media().src).not.toContain("/original/");

    fireEvent.doubleClick(media());

    await waitFor(() => expect(media().src).toContain("/original/a1"));
  });

  it("closes on Escape", () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });
    const onClose = vi.fn();

    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={onClose} />);
    fireEvent.keyDown(screen.getByTestId("desktop-viewer"), { key: "Escape" });

    expect(onClose).toHaveBeenCalled();
  });

  it("Esc closes the open Info pane first, the photo only on the next Esc (#548c)", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });
    const onClose = vi.fn();
    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText("Info"));
    expect(screen.getByTestId("viewer-info-panel")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("viewer-info-panel")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("the Info pane sits under the top bar, inside the content row (#548c)", () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });
    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Info"));
    const root = screen.getByTestId("desktop-viewer");
    const bar = root.querySelector(".desktop-viewer__topbar")!;
    expect(bar.parentElement).toBe(root);
    expect(screen.getByTestId("viewer-info-panel").parentElement).toHaveClass("desktop-viewer__content");
  });

  it("closes on the toolbar back button", () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });
    const onClose = vi.fn();

    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText("Back"));

    expect(onClose).toHaveBeenCalled();
  });

  it("navigates with arrow keys but stops at the bounds", () => {
    const items = [makeItem("a1"), makeItem("a2"), makeItem("a3")];
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2"), a3: makeDetail("a3") });
    const onIndexChange = vi.fn();

    const { rerender } = render(
      <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={onIndexChange} onClose={() => {}} />,
    );
    const root = screen.getByTestId("desktop-viewer");

    fireEvent.keyDown(root, { key: "ArrowLeft" });
    expect(onIndexChange).not.toHaveBeenCalled();

    fireEvent.keyDown(root, { key: "ArrowRight" });
    expect(onIndexChange).toHaveBeenCalledWith(1);

    onIndexChange.mockClear();
    rerender(<DesktopViewer libraryId={1} items={items} index={2} onIndexChange={onIndexChange} onClose={() => {}} />);
    fireEvent.keyDown(screen.getByTestId("desktop-viewer"), { key: "ArrowRight" });
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it("plays video inline only after the play button is clicked", () => {
    const items = [makeItem("v1", { is_video: true })];
    mockDetail({ v1: makeDetail("v1", { is_video: true }) });

    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);

    expect(screen.queryByTestId("viewer-video")).toBeNull();
    fireEvent.click(screen.getByLabelText("Play video"));

    const video = screen.getByTestId("viewer-video");
    expect(video.getAttribute("src")).toContain("/original/v1");
  });

  it("keeps Esc and arrow keys working after the play button unmounts and focus falls to body", () => {
    const items = [makeItem("v1", { is_video: true }), makeItem("v2", { is_video: true })];
    mockDetail({ v1: makeDetail("v1", { is_video: true }), v2: makeDetail("v2", { is_video: true }) });
    const onClose = vi.fn();
    const onIndexChange = vi.fn();

    render(
      <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={onIndexChange} onClose={onClose} />,
    );

    fireEvent.click(screen.getByLabelText("Play video"));
    expect(screen.getByTestId("viewer-video")).toBeTruthy();

    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);

    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(onIndexChange).toHaveBeenCalledWith(1);

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("plays a Live Photo on hover using the live-photo route, never the original still", () => {
    const items = [makeItem("lp1", { is_live_photo: true })];
    mockDetail({ lp1: makeDetail("lp1", { is_live_photo: true }) });

    const { container } = render(
      <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const wrap = container.querySelector(".desktop-viewer__media-wrap") as HTMLElement;
    expect(screen.queryByTestId("viewer-live-video")).toBeNull();

    fireEvent.mouseEnter(wrap);
    const video = screen.getByTestId("viewer-live-video");
    expect(video.getAttribute("src")).toContain("/livephoto/lp1/video");
    expect(video.getAttribute("src")).not.toContain("/original/");

    fireEvent.mouseLeave(wrap);
    expect(screen.queryByTestId("viewer-live-video")).toBeNull();
  });

  it("shows the info panel with date, camera, people, albums, location, file name, and size", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Info"));

    const panel = await screen.findByTestId("viewer-info-panel");
    expect(panel).toHaveTextContent("iPhone 15 Pro");
    expect(panel).toHaveTextContent("Alex");
    expect(panel).toHaveTextContent("Trip");
    expect(panel).toHaveTextContent("San Francisco, CA");
    expect(panel).toHaveTextContent("a1.jpg");
    expect(panel).toHaveTextContent("2.3 MB");
  });


  it("says the original is stored outside the library and never requests /original (#78)", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1", { original_outside_library: true }) });

    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);

    expect(await screen.findByTestId("original-outside-note")).toHaveTextContent(
      "The original is stored outside the library and isn't available.",
    );
    fireEvent.load(screen.getAllByRole("img")[0]);
    const still = screen.getAllByRole("img").find((img) => img.getAttribute("src")?.includes("/thumb/a1"));
    expect(still).toBeTruthy();
    expect(document.querySelector('img[src*="/original/"]')).toBeNull();
  });

  it("the info panel says before download when only a smaller copy is on disk", async () => {
    const items = [makeItem("a1"), makeItem("a2")];
    mockDetail({ a1: makeDetail("a1", { original_available: false }), a2: makeDetail("a2", { original_available: true }) });

    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Info"));
    const panel = await screen.findByTestId("viewer-info-panel");
    expect(await screen.findByTestId("original-missing-note")).toHaveTextContent(
      "Only a smaller copy is on this server \u2014 downloads won't be the original.",
    );
    expect(panel).toContainElement(screen.getByTestId("original-missing-note"));

    cleanup();
    render(<DesktopViewer libraryId={1} items={[items[1]]} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Info"));
    expect(await screen.findByTestId("viewer-info-panel")).toHaveTextContent("Alex");
    expect(screen.queryByTestId("original-missing-note")).toBeNull();
  });

  it("shows coordinates, not a looked-up name, for GPS without a place record, and Unknown place for unusable GPS", async () => {
    const items = [makeItem("a1"), makeItem("a2")];
    mockDetail({
      a1: makeDetail("a1", { place: null, place_address: null, place_country_code: null, latitude: 52.2297, longitude: 21.0122 }),
      a2: makeDetail("a2", { place: null, place_address: null, place_country_code: null, latitude: 999, longitude: 0 }),
    });
    const { rerender } = render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Info"));
    const panel = await screen.findByTestId("viewer-info-panel");
    expect(panel).toHaveTextContent("52.2297° N, 21.0122° E");
    // D41: the title is never the coordinates nor a file name; line 1 is
    // "date at time", line 2 the position.
    const title = document.querySelector(".desktop-viewer__title-primary");
    expect(title?.textContent).toMatch(/2024/);
    expect(title?.textContent).not.toContain("a1.jpg");
    expect(title?.textContent).not.toContain("52.2297");
    const line = document.querySelector(".desktop-viewer__title-secondary")?.textContent;
    expect(line).toBe("1 of 2");
    expect(global.fetch).toHaveBeenCalled();
    for (const call of (global.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls) {
      expect(String(call[0])).toMatch(/^\/api\//);
    }
    rerender(<DesktopViewer libraryId={1} items={items} index={1} onIndexChange={() => {}} onClose={() => {}} />);
    await screen.findAllByText("Unknown place");
  });

  it("downloads the file only on an explicit click, not before", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });
    let downloadHref = "";
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloadHref = this.href;
    });

    const { container } = render(
      <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const media = container.querySelector(".desktop-viewer__media") as HTMLImageElement;
    expect(clickSpy).not.toHaveBeenCalled();
    expect(media.src).not.toContain("download=1");

    fireEvent.click(screen.getByLabelText("Download"));

    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
    // The explicit Download click carries the audit marker; the zoomed-in
    // `<img>` src the viewer may already be showing never does.
    expect(downloadHref).toContain("download=1");
    expect(media.src).not.toContain("download=1");
    clickSpy.mockRestore();
  });

  it("zooms and downloads the edited version when the asset has one; the ▾ menu downloads the unmodified original (#507)", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1", { has_edited: true }) });
    let downloadHref = "";
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloadHref = this.href;
    });

    const { container } = render(
      <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const media = () => container.querySelector(".desktop-viewer__media") as HTMLImageElement;
    await screen.findByLabelText("Show Original");

    fireEvent.doubleClick(media());
    await waitFor(() => expect(media().src).toContain("/original/a1"));
    expect(media().src).toContain("version=edited");

    fireEvent.click(screen.getByLabelText("Download"));
    await waitFor(() => expect(downloadHref).toContain("version=edited"));

    fireEvent.click(screen.getByLabelText("More Download Options"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Download Unmodified Original" }));
    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(2));
    expect(downloadHref).not.toContain("version=edited");
    expect(downloadHref).not.toContain("format=jpeg");
    clickSpy.mockRestore();
  });

  it("has exactly one Download button, edited or not (no duplicate icon)", async () => {
    for (const has_edited of [true, false]) {
      const items = [makeItem("a1")];
      mockDetail({ a1: makeDetail("a1", { has_edited }) });
      const { unmount } = render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
      await screen.findByLabelText("Download");
      await act(async () => {});
      expect(screen.getAllByLabelText("Download")).toHaveLength(1);
      expect(screen.queryByLabelText("Download Original")).toBeNull();
      expect(document.querySelectorAll('.desktop-viewer__topbar-right [data-testid="download-menu"]')).toHaveLength(1);
      unmount();
    }
  });

  it("the ▾ only exists for an edited photo: plain Download otherwise (#509)", async () => {
    for (const has_edited of [true, false]) {
      const items = [makeItem("a1")];
      mockDetail({ a1: makeDetail("a1", { has_edited }) });
      const { unmount } = render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
      await screen.findByLabelText("Download");
      await act(async () => {});
      expect(screen.queryByLabelText("More Download Options") !== null).toBe(has_edited);
      expect(screen.getByTestId("download-menu").classList.contains("download-menu--plain")).toBe(!has_edited);
      unmount();
    }
  });

  it("where folders can be picked and the photo is not edited, the ▾ holds only Export to Folder… (#509)", async () => {
    vi.stubGlobal("showDirectoryPicker", vi.fn());
    mockDetail({ a1: makeDetail("a1", { has_edited: false }) });
    render(<DesktopViewer libraryId={1} items={[makeItem("a1")]} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    await screen.findByLabelText("Download");
    fireEvent.click(screen.getByLabelText("More Download Options"));
    expect(screen.getAllByRole("menuitem").map((entry) => entry.textContent)).toEqual(["Export to Folder…"]);
    vi.unstubAllGlobals();
  });

  it("offers Share only where files can be shared, and Export to Folder… only where a folder can be picked", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1", { has_edited: true }) });
    const { unmount } = render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    await screen.findByLabelText("Download");
    expect(screen.queryByLabelText("Share")).toBeNull();
    fireEvent.click(await screen.findByLabelText("More Download Options"));
    expect(screen.queryByRole("menuitem", { name: "Export to Folder…" })).toBeNull();
    unmount();

    vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share: vi.fn() });
    vi.stubGlobal("showDirectoryPicker", vi.fn());
    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    await screen.findByLabelText("Share");
    fireEvent.click(screen.getByLabelText("More Download Options"));
    expect(screen.getByRole("menuitem", { name: "Export to Folder…" })).toBeInTheDocument();
  });

  it("has no edit, delete, or favorite-write controls", () => {
    const items = [makeItem("a1", { favorite: true })];
    mockDetail({ a1: makeDetail("a1") });

    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);

    expect(screen.queryByLabelText(/delete/i)).toBeNull();
    expect(screen.queryByLabelText(/edit/i)).toBeNull();
    expect(screen.queryByLabelText(/favorite/i)).toBeNull();
  });

  it("works at a real 1440x900 desktop viewport, not the fixed 800x600 test stub", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    const rectSpy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      width: 1440,
      height: 900,
      top: 0,
      left: 0,
      right: 1440,
      bottom: 900,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    });

    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    const { container } = render(
      <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const media = container.querySelector(".desktop-viewer__media") as HTMLImageElement;
    fireEvent.doubleClick(media);

    // Pan drag using coordinates up to the 1440px-wide viewport's edge --
    // only meaningful at this viewport, not the harness's default 800x600.
    fireEvent.mouseDown(screen.getByTestId("desktop-viewer-stage").querySelector("img") as HTMLImageElement, {
      clientX: 1400,
      clientY: 850,
    });
    fireEvent.mouseMove(screen.getByTestId("desktop-viewer-stage"), { clientX: 1300, clientY: 800 });
    fireEvent.mouseUp(screen.getByTestId("desktop-viewer-stage"));

    await waitFor(() => expect(media.src).toContain("/original/a1"));
    rectSpy.mockRestore();
  });

  it("toggles Show Original to the unedited file and back, only for an edited photo", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1", { has_edited: true }) });

    const { container } = render(
      <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const media = () => container.querySelector(".desktop-viewer__media") as HTMLImageElement;
    const toggle = await screen.findByLabelText("Show Original");

    fireEvent.click(toggle);
    expect(media().src).toContain("/original/a1");
    expect(media().src).not.toContain("version=edited");
    expect(media().src).not.toContain("download=1");

    fireEvent.click(toggle);
    expect(media().src).not.toContain("/original/a1");
  });

  it("has no Show Original toggle when the asset has no edited version", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1", { has_edited: false }) });

    render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);

    await screen.findByLabelText("Download");
    expect(screen.queryByLabelText("Show Original")).toBeNull();
  });

  it("loads full quality automatically once the preview has rendered, without requiring a zoom", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1") });

    const { container } = render(
      <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const media = () => container.querySelector(".desktop-viewer__media") as HTMLImageElement;
    expect(media().src).toContain("?size=preview");

    fireEvent.load(media());

    await waitFor(() => expect(media().src).toContain("/original/a1"));
  });

  it("skips the automatic full-quality load when the browser's data saver is on, but zoom still loads it", async () => {
    Object.defineProperty(window.navigator, "connection", { configurable: true, value: { saveData: true } });
    try {
      const items = [makeItem("a1")];
      mockDetail({ a1: makeDetail("a1") });

      const { container } = render(
        <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
      );
      const media = () => container.querySelector(".desktop-viewer__media") as HTMLImageElement;

      fireEvent.load(media());
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(media().src).not.toContain("/original/");

      fireEvent.doubleClick(media());
      await waitFor(() => expect(media().src).toContain("/original/a1"));
    } finally {
      delete (window.navigator as { connection?: unknown }).connection;
    }
  });

  it("never requests the unedited original for the automatic full-quality load of an edited photo", async () => {
    const items = [makeItem("a1")];
    mockDetail({ a1: makeDetail("a1", { has_edited: true }) });

    const { container } = render(
      <DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const media = () => container.querySelector(".desktop-viewer__media") as HTMLImageElement;

    // Fire onLoad before the asset detail (has_edited) fetch resolves --
    // the automatic load must wait for it instead of briefly requesting
    // plain `/original`.
    fireEvent.load(media());
    expect(media().src).toContain("?size=preview");

    await waitFor(() => expect(media().src).toContain("/original/a1"));
    expect(media().src).toContain("version=edited");
  });

  it("zooms with ctrl+wheel (clamped to 6x), double-click goes to 2.5x, and drag pans within bounds", async () => {
    mockDetail({ a1: makeDetail("a1") });
    const { container } = render(
      <DesktopViewer libraryId={1} items={[makeItem("a1", { width: 1000, height: 1000 })]} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const stage = screen.getByTestId("desktop-viewer-stage");
    const still = container.querySelector(".viewer-still") as HTMLElement;

    // A plain wheel scrolls/does nothing; only ctrl+wheel (trackpad pinch) zooms.
    fireEvent.wheel(stage, { deltaY: -50 });
    expect(still.style.transform).toContain("scale(1)");
    fireEvent.wheel(stage, { deltaY: -10_000, ctrlKey: true });
    expect(still.style.transform).toContain("scale(6)");
    fireEvent.wheel(stage, { deltaY: 10_000, ctrlKey: true });
    expect(still.style.transform).toContain("scale(1)");

    fireEvent.doubleClick(still);
    expect(still.style.transform).toContain("scale(2.5)");
    fireEvent.mouseDown(still, { clientX: 500, clientY: 400 });
    fireEvent.mouseMove(stage, { clientX: -9000, clientY: 400 });
    fireEvent.mouseUp(stage);
    const x = Number(/translate\((-?[\d.]+)px/.exec(still.style.transform)?.[1]);
    const fit = Math.min(window.innerWidth, window.innerHeight); // square photo, no layout in jsdom
    expect(x).toBeCloseTo(-(fit * 2.5 - window.innerWidth) / 2);
    fireEvent.doubleClick(still);
    expect(still.style.transform).toBe("translate(0px, 0px) scale(1)");
  });
});

describe("DesktopViewer trackpad pinch (#615)", () => {
  function setup() {
    mockDetail({ a1: makeDetail("a1") });
    // Same shape as the window, so no axis is letterboxed and the pan is free.
    const size = { width: window.innerWidth, height: window.innerHeight };
    const { container } = render(
      <DesktopViewer libraryId={1} items={[makeItem("a1", size)]} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const stage = screen.getByTestId("desktop-viewer-stage");
    const still = container.querySelector(".viewer-still") as HTMLElement;
    const view = () => {
      const [x, y, scale] = (still.style.transform.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
      return { x, y, scale };
    };
    // Photo point under a client position, in unscaled px from the centre.
    const under = (clientX: number, clientY: number) => {
      const { x, y, scale } = view();
      return { x: (clientX - window.innerWidth / 2 - x) / scale, y: (clientY - window.innerHeight / 2 - y) / scale };
    };
    const wheel = (scale: number, clientX: number, clientY: number) =>
      fireEvent.wheel(stage, { deltaY: -100 * Math.log(scale), ctrlKey: true, clientX, clientY });
    const gesture = (type: string, scale: number, clientX = 300, clientY = 200) => {
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale, clientX, clientY });
      act(() => void stage.dispatchEvent(event));
    };
    const slider = () => Number((screen.getByTestId("viewer-zoom-slider") as HTMLInputElement).value);
    return { stage, still, view, under, wheel, gesture, slider };
  }

  it("applies each wheel event in full at once, without a transition, and moves the slider", () => {
    const { still, view, wheel, slider } = setup();
    let expected = 1;
    for (const step of [1.1, 1.3, 1.2, 0.9]) {
      wheel(step, 300, 200);
      expected *= step;
      expect(view().scale).toBeCloseTo(expected, 6);
      expect(still.style.transition).toBe("");
      expect(slider()).toBeCloseTo(expected, 1);
    }
  });

  it("keeps the photo point under the cursor in place", () => {
    const { under, wheel } = setup();
    const before = under(300, 200);
    for (const step of [1.2, 1.5, 1.4, 0.8]) {
      wheel(step, 300, 200);
      expect(under(300, 200).x).toBeCloseTo(before.x, 4);
      expect(under(300, 200).y).toBeCloseTo(before.y, 4);
    }
  });

  it("follows Safari's cumulative gesture scale across renders", () => {
    const { view, gesture, under } = setup();
    const before = under(300, 200);
    gesture("gesturestart", 1);
    for (const scale of [1.2, 1.5, 2, 1.8]) {
      gesture("gesturechange", scale);
      expect(view().scale).toBeCloseTo(scale, 6);
    }
    expect(under(300, 200).x).toBeCloseTo(before.x, 4);
    gesture("gestureend", 1.8);
    expect(view().scale).toBeCloseTo(1.8, 6);
    // The next pinch continues from here.
    gesture("gesturestart", 1);
    gesture("gesturechange", 1.5);
    expect(view().scale).toBeCloseTo(2.7, 6);
  });

  it("continues from the slider's zoom, and drops a running double-click animation", () => {
    const { still, view, wheel } = setup();
    fireEvent.change(screen.getByTestId("viewer-zoom-slider"), { target: { value: "2" } });
    wheel(1.5, 300, 200);
    expect(view().scale).toBeCloseTo(3, 6);
    vi.stubGlobal("matchMedia", () => ({ matches: false })); // motion allowed
    try {
      fireEvent.doubleClick(still);
      expect(still.style.transition).not.toBe("");
      wheel(1.5, 300, 200);
      expect(view().scale).toBeCloseTo(1.5, 6);
      expect(still.style.transition).toBe("");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("DesktopViewer pinch-out to close (#615)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function setup(overrides: Partial<AssetListItem> = {}) {
    mockDetail({ a1: makeDetail("a1") });
    const onClose = vi.fn();
    const { container, unmount } = render(
      <DesktopViewer libraryId={1} items={[makeItem("a1", overrides)]} index={0} onIndexChange={() => {}} onClose={onClose} />,
    );
    const stage = screen.getByTestId("desktop-viewer-stage");
    const still = container.querySelector(".viewer-still") as HTMLElement;
    const scale = (el: HTMLElement = still) => Number(/scale\(([\d.]+)\)/.exec(el.style.transform)?.[1]);
    const wheel = (deltaY: number, deltaMode = 0) => fireEvent.wheel(stage, { deltaY, deltaMode, ctrlKey: true, clientX: 300, clientY: 200 });
    const gesture = (type: string, value: number) => {
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale: value, clientX: 300, clientY: 200 });
      act(() => void stage.dispatchEvent(event));
    };
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
    return { container, stage, still, scale, wheel, gesture, wait, onClose, unmount };
  }

  it("shrinks 1:1 below fit, centred, and closes only after the release", () => {
    const { still, scale, wheel, wait, onClose } = setup();
    for (let i = 1; i <= 4; i++) {
      wheel(10);
      expect(scale()).toBeCloseTo(Math.exp(-0.1 * i), 6);
      expect(still.style.transform).toContain("translate(0px, 0px)");
      expect(still.style.transition).toBe("");
      wait(100); // a slow pinch is still one pinch
    }
    expect((screen.getByTestId("viewer-zoom-slider") as HTMLInputElement).value).toBe("1");
    expect(onClose).not.toHaveBeenCalled();
    wait(200);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("springs back to fit when released above the threshold", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false })); // motion allowed
    const { still, scale, wheel, wait, onClose } = setup();
    for (let i = 0; i < 5; i++) wheel(2);
    expect(scale()).toBeCloseTo(0.905, 3);
    wait(200);
    expect(scale()).toBe(1);
    expect(still.style.transition).toContain("transform");
    wait(1000);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("can be taken back: spreading again before the release does not close", () => {
    const { scale, wheel, wait, onClose } = setup();
    for (let i = 0; i < 4; i++) wheel(10);
    for (let i = 0; i < 6; i++) wheel(-10);
    expect(scale()).toBeCloseTo(Math.exp(0.2), 6);
    wait(500);
    expect(scale()).toBeCloseTo(Math.exp(0.2), 6);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Safari: waits for gestureend however long the fingers rest", () => {
    const { scale, gesture, wait, onClose } = setup();
    gesture("gesturestart", 1);
    gesture("gesturechange", 0.9);
    gesture("gestureend", 0.9);
    expect(scale()).toBe(1);
    expect(onClose).not.toHaveBeenCalled();
    gesture("gesturestart", 1);
    gesture("gesturechange", 0.7);
    expect(scale()).toBeCloseTo(0.7, 6);
    wait(5000);
    expect(onClose).not.toHaveBeenCalled();
    gesture("gestureend", 0.7);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ctrl + mouse wheel never closes: notches stop at fit, one small step springs back", () => {
    const { scale, wheel, wait, onClose } = setup();
    for (const [deltaY, mode] of [[120, 0], [100, 0], [66.7, 0], [48, 0], [3, 1]]) {
      for (let i = 0; i < 4; i++) {
        wheel(deltaY, mode);
        expect(scale()).toBe(1);
      }
    }
    wheel(35);
    expect(scale()).toBeLessThan(0.85);
    wait(200);
    expect(scale()).toBe(1);
    wait(1000);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("drops a pending close when the viewer goes away first", () => {
    const { wheel, wait, onClose, unmount } = setup();
    for (let i = 0; i < 4; i++) wheel(10);
    unmount();
    wait(500);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shrinks a video too", () => {
    const { container, scale, gesture } = setup({ is_video: true });
    gesture("gesturestart", 1);
    gesture("gesturechange", 0.8);
    expect(scale(container.querySelector(".desktop-viewer__play-button") as HTMLElement)).toBeCloseTo(0.8, 6);
  });

  it("starts the close zoom from the shrunk photo, into its tile, and ignores later pinches", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const rect = (left: number, top: number, width: number, height: number) =>
      ({ left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRect;
    const { stage, scale, gesture, onClose } = setup();
    const tile = document.createElement("button");
    tile.dataset.testid = "library-cell";
    tile.dataset.assetId = "a1";
    tile.getBoundingClientRect = () => rect(0, 0, 100, 100);
    document.body.appendChild(tile);
    // Like a browser: the measured box follows the stage's own transform.
    stage.getBoundingClientRect = () => {
      const s = Number(/scale\(([\d.]+)\)/.exec(stage.style.transform)?.[1] ?? 1);
      return rect(400 - 400 * s, 300 - 300 * s, 800 * s, 600 * s);
    };
    const frames: Keyframe[][] = [];
    let finish = () => {};
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const root = screen.getByTestId("desktop-viewer");
    for (const el of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
      el.animate = ((keyframes: Keyframe[]) => {
        if (el === stage) frames.push(keyframes);
        return { finished, cancel: () => {} };
      }) as unknown as typeof el.animate;
    }
    try {
      gesture("gesturestart", 1);
      gesture("gesturechange", 0.7);
      gesture("gestureend", 0.7);
      expect(frames).toHaveLength(1);
      expect(frames[0][0].transform).toBe("translate(0px, 0px) scale(0.7)");
      // A square photo fits 600 px, so a 100 px tile is 1/6, centred at 50,50.
      const end = (String(frames[0][1].transform).match(/-?[\d.]+/g) ?? []).map(Number);
      expect(end[0]).toBeCloseTo(-350, 4);
      expect(end[1]).toBeCloseTo(-250, 4);
      expect(end[2]).toBeCloseTo(1 / 6, 6);
      // The stage carries the shrink now; the photo inside must not add its own.
      expect(scale()).toBe(1);
      expect(stage.style.transform).toBe("");
      gesture("gesturestart", 1);
      gesture("gesturechange", 0.5);
      expect(scale()).toBe(1);
      expect(onClose).not.toHaveBeenCalled();
      await act(async () => finish());
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      tile.remove();
    }
  });
});

describe("DesktopViewer fit, zoom and pan (#267)", () => {
  const items = [makeItem("a1", { width: 4000, height: 3000 }), makeItem("a2"), makeItem("a3")];
  function setup(index = 1) {
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2"), a3: makeDetail("a3") });
    const onIndexChange = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <DesktopViewer libraryId={1} items={items} index={index} onIndexChange={onIndexChange} onClose={onClose} />,
    );
    const still = container.querySelector(".viewer-still") as HTMLElement;
    return { still, onIndexChange, onClose };
  }
  function drag(still: HTMLElement, from: [number, number], to: [number, number]) {
    fireEvent.mouseDown(still, { clientX: from[0], clientY: from[1] });
    fireEvent.mouseMove(window, { clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2 });
    fireEvent.mouseMove(window, { clientX: to[0], clientY: to[1] });
    fireEvent.mouseUp(window, { clientX: to[0], clientY: to[1] });
  }

  it("lays the still out in a 0-min grid track so it cannot outgrow the stage", () => {
    const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
    const rule = /\.viewer-still \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("grid-template: minmax(0, 1fr) / minmax(0, 1fr)");
    expect(rule).toContain("min-height: 0");
  });

  it("at fit, a horizontal drag pages and a drag down closes", () => {
    const { still, onIndexChange, onClose } = setup();
    drag(still, [500, 400], [300, 410]);
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
    drag(still, [300, 400], [500, 390]);
    expect(onIndexChange).toHaveBeenLastCalledWith(0);
    drag(still, [500, 300], [505, 500]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows the neighbours beside the photo and moves them with the drag (#286)", () => {
    const { still } = setup();
    const stage = screen.getByTestId("desktop-viewer-stage");
    const neighbours = () => [...stage.querySelectorAll<HTMLElement>(".desktop-viewer__neighbour")];
    expect(neighbours()).toHaveLength(2);
    expect(neighbours()[0].querySelector("img")?.getAttribute("src")).toContain("/thumb/a1?size=preview");
    expect(neighbours()[1].querySelector("img")?.getAttribute("src")).toContain("/thumb/a3?size=preview");
    fireEvent.mouseDown(still, { clientX: 500, clientY: 400 });
    fireEvent.mouseMove(window, { clientX: 440, clientY: 400 });
    expect(neighbours()[1].style.transform).toBe("translateX(calc(100% + 16px + -60px))");
    expect(still.style.transform).toBe("translate(-60px, 0px) scale(1)");
    fireEvent.mouseUp(window, { clientX: 440, clientY: 400 });
  });

  it("has no neighbour past the ends and rubber-bands the drag there (#286)", () => {
    const { still } = setup(0);
    const stage = screen.getByTestId("desktop-viewer-stage");
    expect(stage.querySelectorAll(".desktop-viewer__neighbour")).toHaveLength(1);
    fireEvent.mouseDown(still, { clientX: 500, clientY: 400 });
    fireEvent.mouseMove(window, { clientX: 700, clientY: 400 });
    const x = Number(/translate\((-?[\d.]+)px/.exec(still.style.transform)![1]);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(200 * 0.6);
    fireEvent.mouseUp(window, { clientX: 700, clientY: 400 });
  });

  it("slides to the next photo before the index moves when motion is allowed (#286)", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const { still, onIndexChange } = setup();
    drag(still, [500, 400], [300, 400]);
    expect(onIndexChange).not.toHaveBeenCalled();
    expect(still.style.transform).toMatch(/^translate\(-\d+px, 0px\) scale\(1\)$/);
    expect(still.style.transition).toContain("transform");
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onIndexChange).toHaveBeenCalledWith(2);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("at fit, a short drag or a drag up snaps back without paging or closing", () => {
    const { still, onIndexChange, onClose } = setup();
    drag(still, [500, 400], [460, 400]);
    drag(still, [500, 400], [500, 200]);
    expect(onIndexChange).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(still.style.transform).toBe("translate(0px, 0px) scale(1)");
  });

  it("follows the drag on the window, so panning past the stage still reaches the edge in both axes", () => {
    const { still, onIndexChange } = setup(0);
    fireEvent.doubleClick(still, { clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 });
    expect(still.style.transform).toContain("scale(2.5)");
    drag(still, [500, 400], [9000, 9000]);
    const [x, y] = (/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(still.style.transform) ?? []).slice(1).map(Number);
    // jsdom has no layout, so the stage is the window.
    const { innerWidth: W, innerHeight: H } = window;
    const ratio = Math.min(W / 4000, H / 3000);
    const bound = { x: Math.max(0, (4000 * ratio * 2.5 - W) / 2), y: Math.max(0, (3000 * ratio * 2.5 - H) / 2) };
    expect(bound.x).toBeGreaterThan(0);
    expect(bound.y).toBeGreaterThan(0);
    expect(x).toBeCloseTo(bound.x);
    expect(y).toBeCloseTo(bound.y);
    expect(onIndexChange).not.toHaveBeenCalled();
    drag(still, [500, 400], [-9000, -9000]);
    expect(still.style.transform).toBe(`translate(${-bound.x}px, ${-bound.y}px) scale(2.5)`);
  });
});

describe("DesktopViewer cursor (#257)", () => {
  function setup() {
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    const { container } = render(
      <DesktopViewer libraryId={1} items={[makeItem("a1", { width: 4000, height: 3000 }), makeItem("a2")]} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const still = container.querySelector(".viewer-still") as HTMLElement;
    return { still, root: screen.getByTestId("desktop-viewer") };
  }

  it("is the plain arrow at fit, never the zoom cursor", () => {
    const { still } = setup();
    expect(still.style.cursor).toBe("default");
    fireEvent.mouseDown(still, { clientX: 500, clientY: 400 });
    expect(still.style.cursor).toBe("default"); // a click or double-click does not flash the hand
    fireEvent.mouseMove(window, { clientX: 400, clientY: 400 });
    expect(still.style.cursor).toBe("grabbing"); // dragging to page
    fireEvent.mouseUp(window, { clientX: 400, clientY: 400 });
    expect(still.style.cursor).toBe("default");
  });

  it("is an open hand when zoomed and a closed hand while the button is held, everywhere in the viewer", () => {
    const { still, root } = setup();
    fireEvent.doubleClick(still, { clientX: 500, clientY: 400 });
    expect(still.style.cursor).toBe("grab");
    fireEvent.mouseDown(still, { clientX: 500, clientY: 400 });
    expect(still.style.cursor).toBe("grabbing");
    expect(root.className).toContain("is-dragging");
    fireEvent.mouseMove(window, { clientX: 450, clientY: 380 });
    expect(still.style.cursor).toBe("grabbing");
    fireEvent.mouseUp(window);
    expect(still.style.cursor).toBe("grab");
    expect(root.className).not.toContain("is-dragging");
  });

  it("keeps the closed hand over the bars while dragging", () => {
    const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
    expect(css).toMatch(/\.desktop-viewer\.is-dragging,\s*\.desktop-viewer\.is-dragging \* \{\s*cursor: grabbing;/);
    expect(readFileSync(join(__dirname, "DesktopViewer.tsx"), "utf-8")).not.toContain("zoom-in");
  });
});

describe("DesktopViewer filmstrip (F14)", () => {
  it("has no filmstrip, as in macOS Photos", () => {
    mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
    render(<DesktopViewer libraryId={1} items={[makeItem("a1"), makeItem("a2")]} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    expect(screen.queryByTestId("viewer-filmstrip")).toBeNull();
  });
});

describe("DesktopViewer chrome (#211)", () => {
  it("fades the top bar 2.5 s after the last pointer move while a video plays, and shows it on move", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mockDetail({ v1: makeDetail("v1", { is_video: true }) });
    render(
      <DesktopViewer libraryId={1} items={[makeItem("v1", { is_video: true })]} index={0} onIndexChange={() => {}} onClose={() => {}} />,
    );
    const bar = () => document.querySelector(".desktop-viewer__topbar") as HTMLElement;
    fireEvent.click(screen.getByLabelText("Play video"));
    fireEvent.play(screen.getByTestId("viewer-video"));
    act(() => void vi.advanceTimersByTime(2000));
    fireEvent.mouseMove(screen.getByTestId("desktop-viewer"));
    act(() => void vi.advanceTimersByTime(2000));
    expect(bar().className).not.toContain("is-chrome-hidden");
    act(() => void vi.advanceTimersByTime(500));
    expect(bar().className).toContain("is-chrome-hidden");
    fireEvent.mouseMove(screen.getByTestId("desktop-viewer"));
    expect(bar().className).not.toContain("is-chrome-hidden");
    fireEvent.pause(screen.getByTestId("viewer-video"));
    act(() => void vi.advanceTimersByTime(10_000));
    expect(bar().className).not.toContain("is-chrome-hidden");
    vi.useRealTimers();
  });

  it("the top bar is the shared 52 px desktop toolbar (grid look) with the title centred in two lines", () => {
    const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
    const start = css.indexOf("\n.desktop-viewer__topbar {");
    const rule = css.slice(start, css.indexOf("}", start));
    expect(rule).toContain("height: var(--size-toolbar-desktop)");
    expect(rule).toContain("background: var(--material-toolbar)");
    expect(rule).toContain("border-bottom: 1px solid var(--color-toolbar-separator)");
    expect(readFileSync(join(__dirname, "..", "tokens.css"), "utf-8")).toContain("--size-toolbar-desktop: 52px");
    // #434: the grid toolbar is exactly as tall.
    expect(css).toMatch(/\.shell__toolbar \{[^}]*height: var\(--size-toolbar-desktop\)/s);
  });

  describe("#302 Mac Photos top bar", () => {
    const open = (items = [makeItem("a1"), makeItem("a2")], index = 0) =>
      render(<DesktopViewer libraryId={1} items={items} index={index} onIndexChange={() => {}} onClose={() => {}} />);

    it("titles with the date, then time, place and N of M", async () => {
      mockDetail({ a1: makeDetail("a1", { date_created: "2026-06-14T21:08:35" }), a2: makeDetail("a2") });
      open();
      const title = screen.getByTestId("viewer-title");
      await waitFor(() => expect(title.textContent).toContain("San Francisco"));
      expect(title.querySelector(".desktop-viewer__title-primary")?.textContent).toBe("San Francisco");
      expect(title.textContent).toMatch(/2026 at 21:08:35 · 1 of 2$/);
    });

    it("never shows a file name, stored or original, in the title", async () => {
      mockDetail({
        a1: makeDetail("a1", { place: null, place_address: null, filename: "ABC-uuid.jpg", original_filename: "IMG_1234.HEIC" }),
        a2: makeDetail("a2"),
      });
      open([makeItem("a1", { filename: "ABC-uuid.jpg" }), makeItem("a2")]);
      fireEvent.click(screen.getByLabelText("Info"));
      await screen.findByTestId("viewer-info-panel");
      const title = screen.getByTestId("viewer-title").textContent ?? "";
      expect(title).toMatch(/2024/);
      expect(title).not.toContain("ABC-uuid");
      expect(title).not.toContain("IMG_1234");
      expect(title).not.toContain("HEIC");
      expect(title).not.toContain("San Francisco");
    });

    it("has no Copy Link button when the library is not shared (#552)", () => {
      setSharedLibraries([]);
      mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
      open();
      expect(screen.queryByRole("button", { name: "Copy Link" })).toBeNull();
      expect(screen.getByRole("button", { name: "Download" })).toBeInTheDocument();
    });

    it("has every icon button named", () => {
      mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
      open();
      for (const name of ["Back", "Zoom Out", "Zoom In", "Copy Link", "Download", "Info"]) {
        expect(screen.getByRole("button", { name })).toBeInTheDocument();
      }
      expect(screen.getByRole("slider", { name: "Zoom" })).toBeInTheDocument();
      expect(screen.queryByLabelText("Close")).toBeNull();
    });

    it("the slider, + and - change the zoom", () => {
      mockDetail({ a1: makeDetail("a1"), a2: makeDetail("a2") });
      open();
      const slider = screen.getByTestId("viewer-zoom-slider") as HTMLInputElement;
      expect(slider.value).toBe("1");
      expect(screen.getByRole("button", { name: "Zoom Out" })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Zoom In" }));
      expect(Number(slider.value)).toBeCloseTo(1.5);
      fireEvent.change(slider, { target: { value: "3" } });
      expect(Number(slider.value)).toBeCloseTo(3);
      fireEvent.click(screen.getByRole("button", { name: "Zoom Out" }));
      expect(Number(slider.value)).toBeCloseTo(2.5);
      fireEvent.change(slider, { target: { value: "1" } });
      expect(slider.value).toBe("1");
    });

    it("uses the viewer background token, which differs between light and dark", () => {
      const tokens = readFileSync(join(__dirname, "..", "tokens.css"), "utf-8");
      const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
      expect(tokens).toMatch(/--color-viewer-bg:\s*#fff;/);
      expect(tokens).toMatch(/--color-viewer-bg:\s*#1e1e1e;/);
      const start = css.indexOf("\n.desktop-viewer {");
      expect(css.slice(start, css.indexOf("}", start))).toContain("var(--color-viewer-bg)");
    });
  });

  // #396: the title updates in place while stepping; it never drops to the
  // date-only fallback or goes empty while the next asset's detail loads.
  it("keeps the previous title until the next detail arrives, never empty", async () => {
    const items = [makeItem("a1"), makeItem("a2", { date: "2024-06-11T11:00:00" })];
    const details: Record<string, AssetDetailResponse> = {
      a1: makeDetail("a1"),
      a2: makeDetail("a2", { place: "Oslo", date_created: "2024-06-11T11:00:00" }),
    };
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const id = url.match(/assets\/([^/?]+)$/)?.[1] ?? "";
        if (id === "a2") await gate;
        return new Response(JSON.stringify(details[id]), { status: 200, headers: { "Content-Type": "application/json" } });
      }),
    );
    const { rerender } = render(<DesktopViewer libraryId={1} items={items} index={0} onIndexChange={() => {}} onClose={() => {}} />);
    const title = screen.getByTestId("viewer-title");
    await waitFor(() => expect(title).toHaveTextContent("San Francisco"));

    const seen: string[] = [];
    const observer = new MutationObserver(() => seen.push(title.textContent ?? ""));
    observer.observe(title, { childList: true, subtree: true, characterData: true });
    rerender(<DesktopViewer libraryId={1} items={items} index={1} onIndexChange={() => {}} onClose={() => {}} />);
    // Same element, still the old place, nothing empty or date-only.
    expect(screen.getByTestId("viewer-title")).toBe(title);
    expect(title).toHaveTextContent("San Francisco");
    release();
    await waitFor(() => expect(title).toHaveTextContent("Oslo"));
    observer.disconnect();
    expect(seen.every((text) => text.trim() !== "")).toBe(true);
    expect(seen.some((text) => /^\d+ \w+ 2024 at/.test(text))).toBe(false);
  });

  // #408: record the title on every commit while stepping fast, same-date
  // neighbours and a failing/dateless asset included; none may be empty.
  it("never renders an empty title on any commit while stepping", async () => {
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
      const primary = document.querySelector(".desktop-viewer__title-primary");
      if (primary) seen.push(primary.textContent ?? "");
    };
    const view = (index: number) => (
      <Profiler id="v" onRender={record}>
        <DesktopViewer libraryId={1} items={items} index={index} onIndexChange={() => {}} onClose={() => {}} />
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
    expect(seen.filter((text) => text.trim() === "")).toEqual([]);
  });
});

describe("Back clears the sidebar toggle (#403)", () => {
  it("reserves the toggle's slot in the top bar and aligns the toggle with the bar", () => {
    const css = readFileSync(join(__dirname, "..", "shell.css"), "utf-8");
    expect(css).toMatch(/\.desktop-viewer__back \{[^}]*margin-right:\s*calc\(30px \+/);
    // #434: 12px centres the toggle in the 52px toolbar, in the grid and the viewer alike.
    expect(css).toMatch(/\n\.sidebar-toggle \{[^}]*top:\s*12px/);
  });
});

describe("DesktopViewer two-finger swipe (#602)", () => {
  // Fingers down reads as negative deltaY (macOS natural scrolling).
  let clock = 1000;
  beforeEach(() => {
    clock = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function setup() {
    mockDetail({ a1: makeDetail("a1") });
    const onClose = vi.fn();
    const { container } = render(
      <DesktopViewer libraryId={1} items={[makeItem("a1", { width: 1000, height: 1000 })]} index={0} onIndexChange={() => {}} onClose={onClose} />,
    );
    const stage = screen.getByTestId("desktop-viewer-stage");
    const still = container.querySelector(".viewer-still") as HTMLElement;
    clock += 500; // past the quiet gap, so the first swipe counts
    return { stage, still, onClose };
  }
  function swipe(stage: HTMLElement, deltas: Array<[number, number]>) {
    for (const [dx, dy] of deltas) {
      clock += 16;
      fireEvent.wheel(stage, { deltaX: dx, deltaY: dy });
    }
  }
  const settle = () => act(() => void vi.advanceTimersByTime(200));

  it("closes on a long swipe down and follows the fingers meanwhile", () => {
    const { stage, still, onClose } = setup();
    swipe(stage, [[0, -30], [0, -30]]);
    expect(still.style.transform).toContain("translate(0px, 60px)");
    expect(onClose).not.toHaveBeenCalled();
    swipe(stage, [[0, -30], [0, -30]]);
    expect(onClose).toHaveBeenCalledTimes(1);
    // The momentum tail does not close it twice.
    swipe(stage, [[0, -50], [0, -50]]);
    settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on a quick flick under the distance, and snaps back from a short slow swipe", () => {
    const { stage, still, onClose } = setup();
    swipe(stage, [[0, -20], [0, -20], [0, -20]]);
    settle();
    expect(onClose).toHaveBeenCalledTimes(1); // 60 px in 48 ms: fast enough
    expect(still.style.transform).toContain("translate(0px, 0px)");
    clock += 500;
    swipe(stage, [[0, -4]]);
    clock += 100;
    swipe(stage, [[0, -4]]);
    clock += 100;
    swipe(stage, [[0, -4]]);
    settle();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(still.style.transform).toContain("translate(0px, 0px)");
  });

  it("snaps back and does not close on a short swipe", () => {
    const { stage, still, onClose } = setup();
    swipe(stage, [[0, -3], [0, -3]]);
    clock += 100;
    swipe(stage, [[0, -20]]);
    expect(still.style.transform).toContain("translate(0px, 26px)");
    settle();
    expect(onClose).not.toHaveBeenCalled();
    expect(still.style.transform).toContain("translate(0px, 0px)");
  });

  it("ignores a horizontal swipe and an upward one", () => {
    const { stage, still, onClose } = setup();
    swipe(stage, [[-40, -10], [-40, -30], [-40, -60]]);
    expect(still.style.transform).toContain("translate(0px, 0px)");
    settle();
    clock += 500;
    swipe(stage, [[0, 60], [0, 60], [0, 60]]);
    settle();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("ignores momentum left over from before the viewer opened", () => {
    mockDetail({ a1: makeDetail("a1") });
    const onClose = vi.fn();
    render(<DesktopViewer libraryId={1} items={[makeItem("a1")]} index={0} onIndexChange={() => {}} onClose={onClose} />);
    const stage = screen.getByTestId("desktop-viewer-stage");
    swipe(stage, [[0, -60], [0, -60], [0, -60]]);
    settle();
    expect(onClose).not.toHaveBeenCalled();
  });

  // Zoomed 2.5x on a square photo in the 1440x900 test window: the photo is
  // 2250 px tall, so it can pan 675 px to its top edge.
  const EDGE = 675;
  function setupZoomed() {
    const all = setup();
    fireEvent.doubleClick(all.still, { clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 });
    expect(all.still.style.transform).toContain("scale(2.5)");
    return { ...all, y: () => Number(/translate\(-?[\d.]+px, (-?[\d.]+)px/.exec(all.still.style.transform)?.[1]) };
  }
  const steps = (n: number, dy: number) => Array.from({ length: n }, (): [number, number] => [0, dy]);
  // Pan to the top edge, then let go.
  function toEdge(stage: HTMLElement) {
    swipe(stage, steps(27, -25));
    settle();
    clock += 500;
  }

  it("pans a zoomed photo and does not close before its top edge", () => {
    const { stage, still, onClose, y } = setupZoomed();
    swipe(stage, steps(11, -50));
    settle();
    expect(y()).toBe(550);
    expect(still.style.transform).toContain("scale(2.5)");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes a zoomed photo at its top edge once the swipe passes the edge, the slack and the threshold", () => {
    const { stage, still, onClose, y } = setupZoomed();
    toEdge(stage);
    expect(y()).toBe(EDGE);
    swipe(stage, steps(2, -20)); // inside the slack: resisted, full size
    expect(y()).toBeGreaterThan(EDGE);
    expect(y()).toBeLessThan(EDGE + 40);
    expect(still.style.transform).toContain("scale(2.5)");
    expect(screen.getByTestId("desktop-viewer").style.background).toBe("");
    swipe(stage, steps(1, -20)); // past it: the close swipe starts from zero
    swipe(stage, steps(2, -40));
    expect(Number(/scale\(([\d.]+)\)/.exec(still.style.transform)?.[1])).toBeLessThan(2.5);
    expect(screen.getByTestId("desktop-viewer").style.background).not.toBe("");
    expect(onClose).not.toHaveBeenCalled();
    swipe(stage, steps(1, -40));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes in the same swipe that panned to the edge while the fingers keep going", () => {
    const { stage, onClose } = setupZoomed();
    swipe(stage, steps(14, -48));
    expect(onClose).not.toHaveBeenCalled();
    swipe(stage, steps(5, -50));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("springs back to the zoomed photo when let go inside the slack or short of the threshold", () => {
    const { stage, still, onClose, y } = setupZoomed();
    toEdge(stage);
    for (const pull of [steps(2, -20), [...steps(3, -20), ...steps(2, -10)]]) {
      swipe(stage, pull);
      expect(y()).toBeGreaterThan(EDGE);
      settle();
      clock += 500;
      expect(y()).toBe(EDGE);
      expect(still.style.transform).toContain("scale(2.5)");
    }
    expect(onClose).not.toHaveBeenCalled();
  });

  it("pans again after the pull past the edge is pushed back up", () => {
    const { stage, onClose, y } = setupZoomed();
    toEdge(stage);
    swipe(stage, [...steps(3, -20), ...steps(1, -30)]);
    swipe(stage, steps(2, 60));
    expect(y()).toBe(EDGE - 30);
    settle();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not close on the momentum of a pan that only reaches the edge while coasting", () => {
    const { stage, onClose, y } = setupZoomed();
    const coast: Array<[number, number]> = [];
    for (let d = 60; d >= 1; d *= 0.95) coast.push([0, -Math.round(d)]);
    swipe(stage, [...steps(2, -60), ...coast]);
    settle();
    expect(y()).toBe(EDGE);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not close on a mostly sideways swipe at the top edge", () => {
    const { stage, onClose } = setupZoomed();
    toEdge(stage);
    swipe(stage, Array.from({ length: 8 }, (): [number, number] => [40, -30]));
    settle();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps momentum off the grid when Esc closes mid-swipe, but not a scroll after a rest", () => {
    const wheel = (target: HTMLElement) => {
      const event = new WheelEvent("wheel", { deltaY: 30, bubbles: true, cancelable: true });
      Object.defineProperty(event, "timeStamp", { value: clock });
      fireEvent(target, event);
      return event.defaultPrevented;
    };
    const { stage, onClose } = setup();
    wheel(stage); // an upward swipe never closes, but its momentum runs on
    clock += 16;
    wheel(stage);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    cleanup();
    clock += 16;
    expect(wheel(document.body)).toBe(true);
    clock += 300;
    expect(wheel(document.body)).toBe(false);
  });

  it("leaves ctrl+wheel to the pinch zoom", () => {
    const { stage, still, onClose } = setup();
    fireEvent.wheel(stage, { deltaY: -10_000, ctrlKey: true, clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 });
    settle();
    expect(onClose).not.toHaveBeenCalled();
    expect(still.style.transform).toBe("translate(0px, 0px) scale(6)");
  });

  // #602 + #615: both gestures wait out a quiet gap before they settle.
  const pinch = (stage: HTMLElement, deltaY: number) =>
    fireEvent.wheel(stage, { deltaY, ctrlKey: true, clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 });
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const scaleOf = (still: HTMLElement) => Number(/scale\(([\d.]+)\)/.exec(still.style.transform)?.[1]);

  it("a pinch takes over from a swipe that has not been released yet", () => {
    const { stage, still, onClose } = setup();
    swipe(stage, [[0, -30], [0, -30]]); // fast enough to close as a flick
    wait(60);
    for (let i = 0; i < 5; i++) pinch(stage, -10);
    wait(1000);
    expect(onClose).not.toHaveBeenCalled();
    expect(scaleOf(still)).toBeGreaterThan(1.4);
  });

  it("the end of a pan does not snap back a photo being pinched below fit", () => {
    const { stage, still } = setup();
    for (let i = 0; i < 2; i++) pinch(stage, -10);
    swipe(stage, [[0, -5]]);
    wait(60);
    for (let i = 0; i < 4; i++) pinch(stage, 10);
    wait(80); // past the pan's release, before the pinch's
    expect(scaleOf(still)).toBeCloseTo(Math.exp(-0.2), 6);
  });

  it("scroll events while a pinch-out settles do not drag the photo, and the pinch still closes", () => {
    const { stage, still, onClose } = setup();
    for (let i = 0; i < 4; i++) pinch(stage, 10);
    swipe(stage, [[0, -20], [0, -20]]);
    expect(still.style.transform).toContain("translate(0px, 0px)");
    expect(scaleOf(still)).toBeCloseTo(Math.exp(-0.4), 6);
    expect(onClose).not.toHaveBeenCalled();
    settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
