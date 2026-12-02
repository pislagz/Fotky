import { createEvent, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TAP_MAX_MS, watchTouchTaps } from "./useTouchTap";

function setup() {
  const scroller = document.createElement("div");
  const tile = document.createElement("img");
  tile.setAttribute("data-asset-id", "x1");
  const other = document.createElement("img");
  other.setAttribute("data-asset-id", "x2");
  scroller.append(tile, other);
  document.body.append(scroller);
  let now = 1000;
  const onTap = vi.fn();
  const stop = watchTouchTaps(scroller, onTap, () => now);
  return { scroller, tile, other, onTap, stop, wait: (ms: number) => (now += ms) };
}

const down = (el: Element, x = 10, y = 10, fingers = 1) =>
  fireEvent.touchStart(el, { touches: Array.from({ length: fingers }, () => ({ clientX: x, clientY: y })) });
const up = (el: Element, x = 10, y = 10) => {
  const event = createEvent.touchEnd(el, { touches: [], changedTouches: [{ clientX: x, clientY: y }] });
  fireEvent(el, event);
  return event;
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("watchTouchTaps", () => {
  it("reports a tile tapped in place and cancels the click that may follow", () => {
    const { tile, onTap } = setup();
    down(tile);
    const end = up(tile, 13, 12);
    expect(onTap).toHaveBeenCalledWith("x1");
    expect(end.defaultPrevented).toBe(true);
  });

  it("ignores a touch that moved past the slop, a press-and-hold, and a list that scrolled", () => {
    const { scroller, tile, onTap, wait } = setup();
    down(tile);
    fireEvent.touchMove(tile, { touches: [{ clientX: 10, clientY: 40 }] });
    up(tile, 10, 40);

    down(tile);
    wait(TAP_MAX_MS + 1);
    up(tile);

    down(tile);
    scroller.scrollTop = 30;
    Object.defineProperty(scroller, "scrollTop", { value: 30, configurable: true });
    up(tile);

    expect(onTap).not.toHaveBeenCalled();
  });

  it("ignores two fingers and a release over a different tile", () => {
    const { tile, other, onTap } = setup();
    down(tile, 10, 10, 2);
    up(tile);

    down(tile);
    up(other);

    expect(onTap).not.toHaveBeenCalled();
  });

  it("leaves a touch to a list handler that cancelled it, even one added later", () => {
    const { scroller, tile, onTap } = setup();
    scroller.addEventListener("touchend", (event) => event.preventDefault());
    down(tile);
    up(tile);
    expect(onTap).not.toHaveBeenCalled();
  });

  it("stops listening when disposed", () => {
    const { tile, onTap, stop } = setup();
    stop();
    down(tile);
    up(tile);
    expect(onTap).not.toHaveBeenCalled();
  });
});
