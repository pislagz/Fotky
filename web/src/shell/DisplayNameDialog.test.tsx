import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MeResponse } from "../api";
import { mockFetch, noContentResponse } from "../testHelpers";
import AccountMenu from "./AccountMenu";
import DisplayNameDialog from "./DisplayNameDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ME: MeResponse = { username: "alice", role: "user", libraries: [], layout_override: null };

describe("display name (#555)", () => {
  it("shows the display name when set, else the username", () => {
    const { rerender } = render(<AccountMenu me={{ ...ME, display_name: "Alice A" }} onLogout={() => {}} />);
    expect(screen.getByText("Alice A")).toBeInTheDocument();
    expect(screen.queryByText("alice")).not.toBeInTheDocument();
    rerender(<AccountMenu me={ME} onLogout={() => {}} />);
    expect(screen.getByText("alice")).toBeInTheDocument();
  });

  it("saves the trimmed name; empty clears it", async () => {
    const fetchMock = mockFetch(() => noContentResponse());
    const onSaved = vi.fn();
    render(<DisplayNameDialog current="Old" username="alice" onClose={() => {}} onSaved={onSaved} />);
    const input = screen.getByRole("textbox", { name: "Display name" });
    expect(input).toHaveValue("Old");
    fireEvent.change(input, { target: { value: "  New Name " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const call = fetchMock.mock.calls[0];
    expect(call[0]).toBe("/api/me/display-name");
    expect(JSON.parse(String(call[1]?.body))).toEqual({ display_name: "New Name" });
  });
});
