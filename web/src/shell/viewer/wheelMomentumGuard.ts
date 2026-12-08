// #602: after a two-finger swipe closes the photo, macOS keeps sending inertial
// wheel events for ~0.5-1.5 s. The viewer is gone by then, so they would scroll
// the grid under it. This swallows the rest of that gesture: events keep being
// cancelled until a quiet gap, with a hard cap so a stuck stream can't lock the
// grid. A fresh gesture after the gap scrolls normally.
export const MOMENTUM_GAP_MS = 180;
export const MOMENTUM_MAX_MS = 1500;

export interface MomentumGuard {
  // True when this wheel event belongs to the swallowed gesture.
  shouldSuppress(now: number): boolean;
  arm(now: number): void;
  active(): boolean;
  disarm(): void;
}

export function createMomentumGuard(): MomentumGuard {
  let armedAt = 0;
  let last = 0;
  let on = false;
  return {
    arm(now) {
      on = true;
      armedAt = now;
      last = now;
    },
    active: () => on,
    disarm() {
      on = false;
    },
    shouldSuppress(now) {
      if (!on) return false;
      if (now - last >= MOMENTUM_GAP_MS || now - armedAt >= MOMENTUM_MAX_MS) {
        on = false;
        return false;
      }
      last = now;
      return true;
    },
  };
}

const guard = createMomentumGuard();
let listening = false;

function onWheel(event: WheelEvent) {
  if (event.ctrlKey) return; // pinch is not scroll momentum
  if (guard.shouldSuppress(performance.now())) event.preventDefault();
  else if (!guard.active()) {
    window.removeEventListener("wheel", onWheel, { capture: true });
    listening = false;
  }
}

// Call when a trackpad swipe closes the viewer.
export function suppressWheelMomentum(): void {
  guard.arm(performance.now());
  if (listening) return;
  listening = true;
  window.addEventListener("wheel", onWheel, { capture: true, passive: false });
}

export function wheelMomentumActive(): boolean {
  return guard.active();
}
