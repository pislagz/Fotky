import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import MobileGridHeader from "./MobileGridHeader";

// #538: the scrim is a sibling layer before the content, never a parent of it.
describe("MobileGridHeader scrim layer (#538)", () => {
  it("puts the scrim first and keeps title and Select outside it", () => {
    render(
      <MobileGridHeader showSelect selectMode={false} onToggleSelect={() => {}}>
        <div data-testid="title">Library</div>
      </MobileGridHeader>,
    );
    const bar = screen.getByTestId("top-bar");
    const bg = screen.getByTestId("top-bar-bg");
    expect(bar.firstElementChild).toBe(bg);
    expect(bg.parentElement).toBe(bar);
    expect(bg.children).toHaveLength(0);
    expect(bg.contains(screen.getByTestId("title"))).toBe(false);
    expect(bg.contains(screen.getByRole("button", { name: "Select" }))).toBe(false);
  });
});
