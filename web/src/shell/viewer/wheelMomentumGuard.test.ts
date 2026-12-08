import { describe, expect, it } from "vitest";
import { MOMENTUM_GAP_MS, MOMENTUM_MAX_MS, createMomentumGuard } from "./wheelMomentumGuard";

describe("momentum guard", () => {
  it("does nothing until armed", () => {
    expect(createMomentumGuard().shouldSuppress(100)).toBe(false);
  });

  it("suppresses events within the gap, extending as they keep coming", () => {
    const g = createMomentumGuard();
    g.arm(0);
    let t = 0;
    for (let i = 0; i < 20; i++) {
      t += MOMENTUM_GAP_MS - 20;
      if (t - 0 >= MOMENTUM_MAX_MS) break;
      expect(g.shouldSuppress(t)).toBe(true);
    }
  });

  it("lets a new gesture after the gap through, and stays off", () => {
    const g = createMomentumGuard();
    g.arm(0);
    expect(g.shouldSuppress(50)).toBe(true);
    expect(g.shouldSuppress(50 + MOMENTUM_GAP_MS)).toBe(false);
    expect(g.active()).toBe(false);
    expect(g.shouldSuppress(50 + MOMENTUM_GAP_MS + 10)).toBe(false);
  });

  it("stops at the hard cap even if events never pause", () => {
    const g = createMomentumGuard();
    g.arm(0);
    let t = 0;
    while (t < MOMENTUM_MAX_MS - 16) {
      t += 16;
      expect(g.shouldSuppress(t)).toBe(true);
    }
    expect(g.shouldSuppress(MOMENTUM_MAX_MS)).toBe(false);
    expect(g.shouldSuppress(MOMENTUM_MAX_MS + 16)).toBe(false);
  });
});
