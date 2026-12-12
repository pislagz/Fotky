import { describe, expect, it } from "vitest";
import { MOMENTUM_FAILSAFE_MS, MOMENTUM_GAP_MS, createMomentumGuard, suppressWheelMomentum } from "./wheelMomentumGuard";

// Natural scrolling: fingers down is negative deltaY.
function harness(lastSwipeDelta = -20) {
  const guard = createMomentumGuard();
  let t = 1000;
  guard.arm(t, lastSwipeDelta);
  return {
    guard,
    // Feeds deltas `dt` ms apart; returns which were suppressed.
    feed(deltas: number[], dt = 16) {
      return deltas.map((d) => guard.shouldSuppress((t += dt), d));
    },
  };
}
// A macOS-like tail: whole pixels, decaying from `from` to 1.
function tail(from: number, decay = 0.95): number[] {
  const out: number[] = [];
  for (let d = from; d >= 1; d *= decay) out.push(-Math.round(d));
  return out;
}
const all = (seen: boolean[]) => seen.every(Boolean);

describe("momentum guard", () => {
  it("does nothing until armed", () => {
    expect(createMomentumGuard().shouldSuppress(100, -10)).toBe(false);
  });

  it("swallows the rest of a swipe that is still speeding up, then its whole tail", () => {
    const { guard, feed } = harness(-20);
    expect(all(feed([-28, -41, -60, -75, -80]))).toBe(true);
    const momentum = tail(82);
    expect(momentum.length * 16).toBeGreaterThan(1000); // well past the old 400 ms cap
    expect(all(feed(momentum))).toBe(true);
    expect(guard.active()).toBe(true);
  });

  it("swallows a tail at 120 Hz", () => {
    expect(all(harness(-30).feed(tail(40, 0.975), 8))).toBe(true);
  });

  it("tolerates one-unit jitter at the end of the tail", () => {
    const { feed } = harness(-10);
    expect(all(feed([...tail(10, 0.8), -1, -2, -1, -2, -2, -1, -1]))).toBe(true);
  });

  it("tolerates stalls that coalesce several events into one", () => {
    const { feed } = harness(-40);
    expect(all(feed([-38, -35, -32, -29, -26, -24, -22]))).toBe(true);
    expect(all(feed([-60, -54], 48))).toBe(true);
    expect(all(feed([-16, -15, -14]))).toBe(true);
  });

  it("ignores a tiny backwards twitch as the fingers lift", () => {
    expect(all(harness(-30).feed([-20, 1, 1, -22, -20, -18]))).toBe(true);
  });

  it("releases on a real direction change", () => {
    const { guard, feed } = harness(-20);
    expect(feed([-18, -16, 8])).toEqual([true, true, false]);
    expect(guard.active()).toBe(false);
  });

  it("releases within a few events when the opposite scroll starts gently", () => {
    expect(harness(-20).feed([-18, -16, 1, 2, 4])).toEqual([true, true, true, true, false]);
  });

  it("releases on a second, harder push in the same direction, and stays off", () => {
    const { feed } = harness(-40);
    expect(all(feed([-36, -32, -28, -24, -20]))).toBe(true);
    expect(feed([-60, -80, -70, -20])).toEqual([true, false, false, false]);
  });

  it("releases on a gentle new scroll in the same direction without waiting for a pause", () => {
    const { feed } = harness(-40);
    expect(all(feed([-36, -32, -28, -24, -20, -17]))).toBe(true);
    expect(feed([-1, -2, -3, -4, -4])).toEqual([true, true, true, false, false]);
  });

  it("releases on the first event after a pause, and stays off", () => {
    const { feed } = harness(-20);
    expect(all(feed([-18, -15]))).toBe(true);
    expect(feed([-2], MOMENTUM_GAP_MS)).toEqual([false]);
    expect(feed([-2, -1])).toEqual([false, false]);
  });

  it("measures the pause from the swipe's last event, not from arming", () => {
    expect(harness(-20).feed([-10], MOMENTUM_GAP_MS + 50)).toEqual([false]);
  });

  it("swallows momentum merged into one late event by a page stall", () => {
    // Right at the close, with the fingers still speeding up.
    const early = harness(-30);
    expect(all(early.feed([-600], 200))).toBe(true);
    expect(all(early.feed(tail(60)))).toBe(true);
    // And in the middle of the decay.
    const late = harness(-40);
    expect(all(late.feed([-38, -35, -32, -29, -26, -24, -22]))).toBe(true);
    expect(all(late.feed([-190], 200))).toBe(true);
    expect(all(late.feed(tail(12)))).toBe(true);
  });

  it("releases at once after fingers stop fast momentum and scroll again", () => {
    const { feed } = harness(-40);
    expect(all(feed([-38, -35, -32, -29, -26, -24, -22]))).toBe(true);
    expect(feed([-6], 200)).toEqual([false]);
  });

  it("releases at once after the tail has ended, however hard the new push", () => {
    const { feed } = harness(-20);
    expect(all(feed(tail(20)))).toBe(true);
    expect(feed([-12], 200)).toEqual([false]);
  });

  it("can never block the grid for good", () => {
    const { feed } = harness(-10);
    const seen = feed(Array(Math.ceil(MOMENTUM_FAILSAFE_MS / 16) + 1).fill(-10));
    expect(seen[0]).toBe(true);
    expect(seen.at(-1)).toBe(false);
  });
});

describe("suppressWheelMomentum", () => {
  function fire(timeStamp: number, deltaY: number) {
    const event = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true });
    Object.defineProperty(event, "timeStamp", { value: timeStamp });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it("cancels the tail by event time, then lets a new gesture scroll", () => {
    suppressWheelMomentum(1000, -30);
    expect([1016, 1032, 1048].map((t) => fire(t, -25))).toEqual([true, true, true]);
    expect(fire(1048 + MOMENTUM_GAP_MS, -5)).toBe(false);
    expect(fire(1048 + MOMENTUM_GAP_MS + 16, -5)).toBe(false);
  });
});
