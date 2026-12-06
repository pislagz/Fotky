import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, mockFetch } from "../testHelpers";
import DevicesDialog from "./DevicesDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1";
const DEVICE = {
  id: "d1",
  device: UA,
  device_name: null,
  created_at: "2026-01-02 03:04:05",
  last_seen_at: "2026-01-02 03:04:05",
  is_current: true,
};

describe("DevicesDialog (#551)", () => {
  it("shows the detected name, then renames in place", async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/me/devices" && !init?.method) return jsonResponse([DEVICE]);
      if (url === "/api/me/devices/d1/name" && init?.method === "PUT") {
        return jsonResponse({ ...DEVICE, device_name: JSON.parse(String(init.body)).name });
      }
      throw new Error(`unexpected request: ${url}`);
    });
    render(<DevicesDialog onClose={() => {}} />);

    expect(await screen.findByText("Safari on iPhone")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Rename Safari on iPhone" }));
    fireEvent.change(screen.getByLabelText("Device name"), { target: { value: "Pawel's iPhone" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Pawel's iPhone")).toBeInTheDocument();
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ name: "Pawel's iPhone" });
  });

  it("an unreadable device with no name says Unknown device until renamed", async () => {
    mockFetch(() => jsonResponse([{ ...DEVICE, device: null }]));
    render(<DevicesDialog onClose={() => {}} />);
    expect(await screen.findByText("Unknown device")).toBeInTheDocument();
  });
});
