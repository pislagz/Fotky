// #602: after a two-finger swipe closes the photo, the same gesture keeps
// sending wheel events: first the fingers, which are often still speeding up
// (the close fires mid-swipe), then 1-2 s of macOS momentum. The viewer is gone
// by then, so they would scroll the grid under it. Everything up to the end of
// that momentum is swallowed, and a new gesture is let through at once.
//
// Browsers don't expose the gesture phase, so a new gesture is recognised by
// what momentum never does: pause, turn around, or speed up again after it has
// begun to decay. Elapsed time is no signal; a tail can outlast any short cap.
export const MOMENTUM_GAP_MS = 120; // same quiet gap that ends a swipe in the viewer
export const MOMENTUM_FAILSAFE_MS = 5000; // only so the grid can never stay blocked
// Lifting fingers can twitch a pixel or two backwards; more than this is meant.
const REVERSE_PX = 3;
// The decay has begun once this many events in a row stayed below the peak and
// the speed dropped to this share of it. Before that a rise is the swipe itself.
const DECAY_EVENTS = 4;
const DECAY_RATIO = 0.7;
// A new push rises this far above the slowest point of the decay, for this many
// events in a row (one tall event is a stalled frame's coalesced deltas).
const RISE_RATIO = 1.5;
const RISE_SLACK = 1.5;
const RISE_EVENTS = 2;
// Removing the viewer can stall the page past the gap; the browser then merges
// the queued momentum into one late event. It is told from a new gesture by
// size: it carries the distance the momentum would have covered meanwhile. A
// tail slower than STALL_MIN_SPEED has simply ended, so any gap is a pause.
const STALL_MAX_MS = 600;
const STALL_MIN_SPEED = 0.25; // px/ms, about 4 px per 60 Hz frame
const MOMENTUM_DECAY_MS = 325; // macOS momentum's time constant

export interface MomentumGuard {
  // True when this wheel event still belongs to the closing gesture.
  shouldSuppress(now: number, deltaY: number): boolean;
  // `at` / `deltaY`: time and deltaY of the last event of the closing swipe.
  arm(at: number, deltaY: number): void;
  active(): boolean;
}

export function createMomentumGuard(): MomentumGuard {
  let on = false;
  let armedAt = 0;
  let last = 0;
  let direction = 0;
  let reversedPx = 0;
  let peak = 0;
  let sincePeak = 0;
  let decaying = false;
  let floor = 0; // smallest delta of the decay
  let floorSpeed = 0; // slowest px/ms of the decay
  let rises = 0;
  let lastSpeed = 0; // px/ms of the previous event

  function isMergedMomentum(dt: number, deltaY: number): boolean {
    if (dt >= STALL_MAX_MS || lastSpeed < STALL_MIN_SPEED || Math.sign(deltaY) !== direction) return false;
    const expected = lastSpeed * MOMENTUM_DECAY_MS * (1 - Math.exp(-dt / MOMENTUM_DECAY_MS));
    const size = Math.abs(deltaY);
    // Fingers still speeding up cover more than the last speed predicts.
    return size >= expected / 2 && (!decaying || size <= expected * 2);
  }

  // Whether this event shows a new gesture rather than the old one.
  function isNewGesture(now: number, deltaY: number): boolean {
    const dt = now - last;
    last = now;
    if (now - armedAt >= MOMENTUM_FAILSAFE_MS) return true;
    if (dt >= MOMENTUM_GAP_MS && !isMergedMomentum(dt, deltaY)) return true;
    if (deltaY === 0) return false;
    if (direction === 0) direction = Math.sign(deltaY);
    const size = Math.abs(deltaY);
    if (Math.sign(deltaY) !== direction) {
      reversedPx += size;
      return reversedPx > REVERSE_PX;
    }
    reversedPx = 0;

    const speed = size / Math.max(dt, 4);
    lastSpeed = speed;
    if (!decaying) {
      if (size >= peak) {
        peak = size;
        sincePeak = 0;
      } else if (++sincePeak >= DECAY_EVENTS && size <= peak * DECAY_RATIO) {
        decaying = true;
        floor = size;
        floorSpeed = speed;
      }
      return false;
    }
    // Both must rise: coalesced events raise only the delta, uneven event
    // timing only the speed.
    const rose = size >= floor * RISE_RATIO + RISE_SLACK && speed >= floorSpeed * RISE_RATIO;
    rises = rose ? rises + 1 : 0;
    floor = Math.min(floor, size);
    floorSpeed = Math.min(floorSpeed, speed);
    return rises >= RISE_EVENTS;
  }

  return {
    arm(at, deltaY) {
      on = true;
      armedAt = at;
      last = at;
      direction = Math.sign(deltaY);
      reversedPx = 0;
      peak = Math.abs(deltaY);
      sincePeak = 0;
      decaying = false;
      rises = 0;
      lastSpeed = Math.abs(deltaY) / 16;
    },
    active: () => on,
    shouldSuppress(now, deltaY) {
      if (on && isNewGesture(now, deltaY)) on = false;
      return on;
    },
  };
}

const guard = createMomentumGuard();
let listening = false;

function onWheel(event: WheelEvent) {
  if (event.ctrlKey) return; // pinch is not scroll momentum
  // timeStamp, not performance.now(): removing the viewer can stall the page,
  // and the events queued meanwhile would look like a pause in the gesture.
  if (guard.shouldSuppress(event.timeStamp, event.deltaY)) event.preventDefault();
  else {
    window.removeEventListener("wheel", onWheel, { capture: true });
    listening = false;
  }
}

// Call when a trackpad swipe closes the viewer, with the last swipe event's
// timeStamp and deltaY.
export function suppressWheelMomentum(lastEventAt: number, lastDeltaY: number): void {
  guard.arm(lastEventAt, lastDeltaY);
  if (listening) return;
  listening = true;
  window.addEventListener("wheel", onWheel, { capture: true, passive: false });
}

export function wheelMomentumActive(): boolean {
  return guard.active();
}
