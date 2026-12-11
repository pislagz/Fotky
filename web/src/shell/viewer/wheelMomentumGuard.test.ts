import { describe, expect, it } from "vitest";
import { MOMENTUM_GAP_MS, MOMENTUM_MAX_MS, createMomentumGuard } from "./wheelMomentumGuard";

// Natural scrolling: fingers down is negative deltaY.
describe("momentum guard", () => {
  it("does nothing until armed", () => {
    expect(createMomentumGuard().shouldSuppress(100, -10)).toBe(false);
  });

  it("suppresses a decaying tail in the swipe's direction", () => {
    const g = createMomentumGuard();
    g.arm(0, -40);
    let t = 0;
    let d = -40;
    for (let i = 0; i < 15; i++) {
      t += 16;
      d *= 0.85;
      expect(g.shouldSuppress(t, d)).toBe(true);
    }
    expect(g.active()).toBe(true);
  });

  it("tolerates a one-unit jitter in the tail", () => {
    const g = createMomentumGuard();
    g.arm(0, -3);
    expect(g.shouldSuppress(16, -2)).toBe(true);
    expect(g.shouldSuppress(32, -3)).toBe(true);
  });

  it("releases at once on a new, stronger gesture right after the tail", () => {
    const g = createMomentumGuard();
    g.arm(0, -40);
    expect(g.shouldSuppress(16, -30)).toBe(true);
    expect(g.shouldSuppress(32, -20)).toBe(true);
    expect(g.shouldSuppress(48, -60)).toBe(false);
    expect(g.active()).toBe(false);
    expect(g.shouldSuppress(64, -80)).toBe(false);
  });

  it("releases on a direction change", () => {
    const g = createMomentumGuard();
    g.arm(0, -20);
    expect(g.shouldSuppress(16, -10)).toBe(true);
    expect(g.shouldSuppress(32, 8)).toBe(false);
    expect(g.active()).toBe(false);
  });

  it("releases after a pause, and stays off", () => {
    const g = createMomentumGuard();
    g.arm(0, -20);
    expect(g.shouldSuppress(16, -10)).toBe(true);
    expect(g.shouldSuppress(16 + MOMENTUM_GAP_MS, -5)).toBe(false);
    expect(g.shouldSuppress(16 + MOMENTUM_GAP_MS + 10, -4)).toBe(false);
  });

  it("measures the gap from the swipe's last event, not from arming", () => {
    const g = createMomentumGuard();
    g.arm(0, -20); // swipe ended at t=0 (timer close fires later)
    expect(g.shouldSuppress(MOMENTUM_GAP_MS + 50, -10)).toBe(false);
  });

  it("stops at the hard cap even if a slow decay never pauses", () => {
    const g = createMomentumGuard();
    g.arm(0, -400);
    let t = 0;
    let d = -400;
    while (t < MOMENTUM_MAX_MS - 16) {
      t += 16;
      d *= 0.98;
      expect(g.shouldSuppress(t, d)).toBe(true);
    }
    expect(g.shouldSuppress(MOMENTUM_MAX_MS, d)).toBe(false);
    expect(g.shouldSuppress(MOMENTUM_MAX_MS + 16, d)).toBe(false);
  });
});
