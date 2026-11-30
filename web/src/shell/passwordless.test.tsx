import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import MoreScreen from "./more/MoreScreen";
import type { LibrarySummary, MeResponse } from "../api";

const BASE: MeResponse = { username: "kid", role: "user", libraries: [], layout_override: null };

// #518: Utilities is off by default, so turn Hidden on for this library.
const LIBRARY: LibrarySummary = { id: 1, display_name: "Family", utilities: { enabled: true, imports: false, hidden: true } };

function renderMore(me: MeResponse) {
  return render(<MoreScreen me={me} libraries={[LIBRARY]} activeLibraryId={1} onActiveLibraryChange={() => {}} onNavigate={() => {}} onLogout={() => {}} />);
}

describe("passwordless accounts (#519)", () => {
  it("never see Hidden or Change password on More, and are told to ask an admin", () => {
    renderMore({ ...BASE, has_password: false });
    expect(screen.queryByRole("button", { name: "Hidden" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Change password" })).toBeNull();
    expect(screen.getByText(/Ask an admin to set one/)).toBeTruthy();
  });

  it("keep Hidden and Change password when they have a password", () => {
    renderMore({ ...BASE, has_password: true });
    expect(screen.getByRole("button", { name: "Hidden" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change password" })).toBeTruthy();
  });
});
