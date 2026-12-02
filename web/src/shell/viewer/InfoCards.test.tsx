import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AssetDetailResponse } from "../../api";
import { InfoCards } from "./InfoCards";
import { exifStrip, formatFormatBadge, formatInfoDateLine, formatMegapixelLine } from "./viewerInfo";

vi.mock("../map/MiniMap", () => ({ default: () => <div data-testid="mini-map" /> }));

const bare: AssetDetailResponse = {
  id: "a",
  filename: null,
  original_filename: null,
  title: null,
  description: null,
  date_created: null,
  date_added: null,
  date_modified: null,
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
  width: null,
  height: null,
  original_filesize: null,
  latitude: null,
  longitude: null,
  place: null,
  place_country_code: null,
  place_address: null,
  camera_make: null,
  camera_model: null,
  has_edited: false,
  has_live_photo_video: false,
  people: [],
  albums: [],
};

const rich: AssetDetailResponse = {
  ...bare,
  filename: "X.heic",
  original_filename: "IMG_0031.HEIC",
  date_created: "2026-12-01T15:45:00",
  width: 3024,
  height: 4032,
  original_filesize: 4_300_000,
  latitude: 50.1,
  longitude: 19.9,
  place: "Męcinka",
  camera_make: "Apple",
  camera_model: "iPhone 14 Pro",
  lens_model: "Telephoto Camera — 77 mm ƒ2.8",
  focal_length: 77,
  aperture: 2.8,
  shutter_speed: 3.2,
  iso: 640,
  exposure_bias: 0.1,
  albums: ["Trip"],
};

describe("InfoCards rows", () => {
  it("shows every card for a photo with rich EXIF", () => {
    render(<InfoCards detail={rich} />);
    expect(screen.getByTestId("info-card-date")).toHaveTextContent(/Tuesday • .*2026 • 15:45/);
    expect(screen.getByTestId("info-card-date")).toHaveTextContent("IMG_0031.HEIC");
    const device = screen.getByTestId("info-card-device");
    expect(device).toHaveTextContent("Apple iPhone 14 Pro");
    expect(device).toHaveTextContent("HEIF");
    expect(device).toHaveTextContent("Telephoto Camera");
    expect(device).toHaveTextContent("12 MP • 3024 × 4032 • 4.1 MB");
    expect(screen.getAllByTestId(/^info-exif-/)).toHaveLength(5);
    expect(screen.getByTestId("info-exif-shutter")).toHaveTextContent("3.2 s");
    expect(screen.getByTestId("mini-map")).toBeInTheDocument();
    expect(screen.getByTestId("info-place")).toHaveTextContent("Męcinka");
    expect(screen.getByTestId("info-card-lists")).toHaveTextContent("Trip");
  });

  it("hides cards and rows the library has no data for", () => {
    render(<InfoCards detail={{ ...bare, filename: "a.jpg", date_created: "2024-01-01T10:00:00" }} />);
    expect(screen.getByTestId("info-card-date")).toHaveTextContent("a.jpg");
    expect(screen.getByTestId("info-card-date")).toHaveTextContent("JPEG");
    expect(screen.queryByTestId("info-card-device")).toBeNull();
    expect(screen.queryByTestId("info-exif")).toBeNull();
    expect(screen.queryByTestId("info-card-map")).toBeNull();
    expect(screen.queryByTestId("mini-map")).toBeNull();
    expect(screen.queryByTestId("info-card-lists")).toBeNull();
  });

  it("renders nothing at all for an empty record, and no Adjust or caption controls", () => {
    const { container } = render(<InfoCards detail={bare} />);
    expect(container.querySelectorAll(".info-card")).toHaveLength(0);
    render(<InfoCards detail={rich} />);
    expect(screen.queryByText("Adjust")).toBeNull();
    expect(screen.queryByText(/Caption/)).toBeNull();
  });

  it("omits single EXIF cells that are missing", () => {
    render(<InfoCards detail={{ ...bare, filename: "a.jpg", iso: 100, aperture: 1.8 }} />);
    expect(screen.getAllByTestId(/^info-exif-/).map((cell) => cell.textContent)).toEqual(["ISO 100", "ƒ1.8"]);
  });

  it("shows a place row without a map when GPS has no usable pin", () => {
    render(<InfoCards detail={{ ...bare, place: "Zürich" }} />);
    expect(screen.getByTestId("info-place")).toHaveTextContent("Zürich");
    expect(screen.queryByTestId("mini-map")).toBeNull();
  });
});

describe("info formatters", () => {
  it("formats badge, megapixels and shutter", () => {
    expect(formatFormatBadge("a.HEIC")).toBe("HEIF");
    expect(formatFormatBadge("a.jpg")).toBe("JPEG");
    expect(formatFormatBadge("noext")).toBe("");
    expect(formatMegapixelLine(null, null, "")).toBe("");
    expect(formatMegapixelLine(4000, 3000, "")).toBe("12 MP • 4000 × 3000");
    expect(exifStrip({ shutter_speed: 0.0125 })[0]?.text).toBe("1/80 s");
    expect(formatInfoDateLine("garbage")).toBe("");
  });
});
