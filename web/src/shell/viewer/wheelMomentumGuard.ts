// #602: after a two-finger swipe closes the photo, macOS keeps sending inertial
// wheel events (the momentum tail). The viewer is gone by then, so they would
// scroll the grid under it. Only that tail is swallowed: events must keep
// arriving close together, in the closing swipe's direction, with |deltaY| not
// growing. Anything else (a pause, a reversal, a harder push) is a new gesture
// and releases at once, and a short hard cap bounds the whole thing so the
// grid never feels dead.
export const MOMENTUM_GAP_MS = 70;
export const MOMENTUM_MAX_MS = 400;
// Real tails jitter by a unit or two between events; only a clear rise is a new push.
const GROWTH_RATIO = 1.25;
const GROWTH_SLACK = 1;

export interface MomentumGuard {
  // True when this wheel event is part of the closing gesture's momentum tail.
  shouldSuppress(now: number, deltaY: number): boolean;
  // `at` / `deltaY`: time and deltaY of the last event of the closing swipe.
  arm(at: number, deltaY: number): void;
  active(): boolean;
  disarm(): void;
}

export function createMomentumGuard(): MomentumGuard {
  let armedAt = 0;
  let last = 0;
  let prev = 0;
  let on = false;
  return {
    arm(at, deltaY) {
      on = true;
      armedAt = at;
      last = at;
      prev = deltaY;
    },
    active: () => on,
    disarm() {
      on = false;
    },
    shouldSuppress(now, deltaY) {
      if (!on) return false;
      const reversed = deltaY !== 0 && prev !== 0 && Math.sign(deltaY) !== Math.sign(prev);
      const grew = Math.abs(deltaY) > Math.abs(prev) * GROWTH_RATIO + GROWTH_SLACK;
      if (now - last >= MOMENTUM_GAP_MS || now - armedAt >= MOMENTUM_MAX_MS || reversed || grew) {
        on = false;
        return false;
      }
      last = now;
      if (deltaY !== 0) prev = deltaY;
      return true;
    },
  };
}

const guard = createMomentumGuard();
let listening = false;

function onWheel(event: WheelEvent) {
  if (event.ctrlKey) return; // pinch is not scroll momentum
  if (guard.shouldSuppress(performance.now(), event.deltaY)) event.preventDefault();
  else if (!guard.active()) {
    window.removeEventListener("wheel", onWheel, { capture: true });
    listening = false;
  }
}

// Call when a trackpad swipe closes the viewer, with the last swipe event's
// time (performance.now() clock) and deltaY.
export function suppressWheelMomentum(lastEventAt: number, lastDeltaY: number): void {
  guard.arm(lastEventAt, lastDeltaY);
  if (listening) return;
  listening = true;
  window.addEventListener("wheel", onWheel, { capture: true, passive: false });
}

export function wheelMomentumActive(): boolean {
  return guard.active();
}
