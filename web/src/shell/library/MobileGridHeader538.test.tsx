import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import MobileGridHeader from "./MobileGridHeader";

// #538: the only layer behind the phone grid header is the dark fade, a sibling before the bar.
describe("MobileGridHeader fade layer (#538)", () => {
  it("renders the fade as an empty sibling right before the bar, and no blur layer", () => {
    render(
      <MobileGridHeader showSelect selectMode={false} onToggleSelect={() => {}}>
        <div data-testid="title">Library</div>
      </MobileGridHeader>,
    );
    const bar = screen.getByTestId("top-bar");
    const tint = screen.getByTestId("top-tint");
    expect(screen.queryByTestId("top-blur")).toBeNull();
    expect(tint.nextElementSibling).toBe(bar);
    expect(bar.contains(tint)).toBe(false);
    expect(tint.children).toHaveLength(0);
  });

  it("a pushed grid has no layers (solid grouped background)", () => {
    render(
      <MobileGridHeader
        nav={{ title: "Album", backLabel: "Albums", onBack: () => {} }}
        showSelect
        selectMode={false}
        onToggleSelect={() => {}}
      />,
    );
    expect(screen.queryByTestId("top-blur")).toBeNull();
    expect(screen.queryByTestId("top-tint")).toBeNull();
  });
});
