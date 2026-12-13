// #602: after a two-finger swipe closes the photo, the same gesture keeps
// sending wheel events: first the fingers, which are often still speeding up
// (the close fires mid-swipe), then 1-2 s of macOS momentum. The viewer is gone
// by then, so they would scroll the grid under it. Everything up to the end of
// that momentum is swallowed, and a new gesture is let through at once.
//
// Browsers don't expose the gesture phase, so it is inferred. Releasing is final
// (once one event gets through, the browser may make the rest uncancelable), so
// it needs a sign that the fingers really left the trackpad:
// - a pause, or
// - speeding up again after momentum was seen, or after the short gap and slow
//   restart of fingers being put back down, or
// - turning around.
// Slowing down and speeding up alone is no sign: fingers are uneven, and
// momentum often starts faster than the last finger movement before the lift.
//
// A new gesture must get through from its very first event: once that one is
// cancelled the browser waits for the page on every later event of the same
// gesture, and the whole scroll stutters. So the page is watched for stalls
// (below): a gap it did not cause was made by the fingers.
export const MOMENTUM_GAP_MS = 120; // same quiet gap that ends a swipe in the viewer
// While the photo is still flying back, resting fingers are likelier than a new
// scroll of a grid that isn't there yet.
export const CLOSING_GAP_MS = 250;
export const MOMENTUM_FAILSAFE_MS = 5000; // only so the grid can never stay blocked
// Lifting fingers can twitch a few pixels backwards; more than this is meant.
const REVERSE_PX = 3;
const REVERSE_FINGERS_DOWN_PX = 10; // before there is any sign of a lift
// Momentum sends an event every frame until it is down to a pixel or two, so on
// a page that did not stall a gap this long is the fingers landing.
const LANDING_GAP_MS = 60;
const LANDING_MIN_SIZE = 3;
// The decay has begun once this many events in a row stayed below the peak and
// both size and speed dropped to this share of it.
const DECAY_EVENTS = 4;
const DECAY_RATIO = 0.7;
// Fingers don't slow down this long without stopping: it is momentum.
const MOMENTUM_SEEN_MS = 250;
// Putting the fingers back down leaves a gap of a few frames, then starts slowly.
const TOUCH_GAP_MS = 40;
const TOUCH_SPEED_RATIO = 0.5;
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
const STALL_MIN_SPEED = 0.1; // px/ms, under 2 px per 60 Hz frame
const MOMENTUM_DECAY_MS = 325; // macOS momentum's time constant

export interface MomentumGuard {
  // True when this wheel event still belongs to the closing gesture.
  // `pageRan`: the page is known not to have stalled since the previous event.
  shouldSuppress(now: number, deltaY: number, pageRan?: boolean): boolean;
  // `at` / `deltaY`: time and deltaY of the last event of the closing swipe.
  arm(at: number, deltaY: number): void;
  // The close animation is over and the grid is what gets scrolled from now on.
  viewerGone(at: number): void;
  disarm(): void;
  active(): boolean;
}

export function createMomentumGuard(): MomentumGuard {
  let on = false;
  let armedAt = 0;
  let goneAt = Infinity;
  let last = 0;
  let lastSize = 0;
  let lastSpeed = 0; // px/ms of the previous event
  let direction = 0;
  let reversedPx = 0;
  let reverseLimit = REVERSE_PX;
  let peak = 0;
  let peakSpeed = 0;
  let peakAt = 0;
  let sincePeak = 0;
  let decaying = false;
  let touched = false; // the fingers seem to have been put back down
  let floor = 0; // smallest delta of the decay
  let floorSpeed = 0; // slowest px/ms of the decay
  let rises = 0;

  function startPeak(now: number, size: number, speed: number) {
    peak = size;
    peakSpeed = speed;
    peakAt = now;
    sincePeak = 0;
    decaying = false;
    touched = false;
    rises = 0;
  }

  function isMergedMomentum(dt: number, deltaY: number): boolean {
    if (dt >= STALL_MAX_MS || lastSpeed < STALL_MIN_SPEED || Math.sign(deltaY) !== direction) return false;
    const expected = lastSpeed * MOMENTUM_DECAY_MS * (1 - Math.exp(-dt / MOMENTUM_DECAY_MS));
    const size = Math.abs(deltaY);
    // Before the decay the last speed predicts little: the fingers may have
    // sped up or slowed down during the stall.
    return decaying ? size >= expected / 2 && size <= expected * 2 : size >= expected / 4;
  }

  // Whether this event shows a new gesture rather than the old one.
  function isNewGesture(now: number, deltaY: number, pageRan: boolean): boolean {
    const dt = now - last;
    const momentumSeen = decaying && last - peakAt >= MOMENTUM_SEEN_MS;
    last = now;
    if (now - armedAt >= MOMENTUM_FAILSAFE_MS) return true;
    const closing = now < goneAt;
    if (dt >= (closing ? CLOSING_GAP_MS : MOMENTUM_GAP_MS) && (pageRan || !isMergedMomentum(dt, deltaY))) return true;
    if (deltaY === 0) return false;
    if (pageRan && momentumSeen && !closing && dt >= LANDING_GAP_MS && lastSize >= LANDING_MIN_SIZE) return true;
    if (direction === 0) direction = Math.sign(deltaY);
    const size = Math.abs(deltaY);
    if (Math.sign(deltaY) !== direction) {
      if (momentumSeen) return true; // the lift and its twitch are long past
      if (reversedPx === 0) reverseLimit = touched || dt >= TOUCH_GAP_MS ? REVERSE_PX : REVERSE_FINGERS_DOWN_PX;
      reversedPx += size;
      return reversedPx > reverseLimit;
    }
    reversedPx = 0;

    const speed = size / Math.max(dt, 4);
    const growing = size >= lastSize;
    const slowRestart = dt >= TOUCH_GAP_MS && speed <= lastSpeed * TOUCH_SPEED_RATIO;
    lastSize = size;
    lastSpeed = speed;
    if (slowRestart && !momentumSeen) {
      decaying = true;
      touched = true;
      floor = size;
      floorSpeed = speed;
      rises = 0;
      return false;
    }
    if (!decaying) {
      // Both must drop: an event merged by a stall is tall but not fast.
      if (size >= peak || speed >= peakSpeed) startPeak(now, size, speed);
      else if (++sincePeak >= DECAY_EVENTS && size <= peak * DECAY_RATIO && speed <= peakSpeed * DECAY_RATIO) {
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
    if (rises < RISE_EVENTS) return false;
    // Fingers speed up gradually; the hand-over to momentum is one jump.
    if (momentumSeen || (touched && growing && !closing)) return true;
    startPeak(now, size, speed); // still the closing gesture, speeding up again
    return false;
  }

  return {
    arm(at, deltaY) {
      on = true;
      armedAt = at;
      goneAt = Infinity;
      last = at;
      lastSize = Math.abs(deltaY);
      lastSpeed = lastSize / 16;
      direction = Math.sign(deltaY);
      reversedPx = 0;
      startPeak(at, lastSize, lastSpeed);
    },
    viewerGone(at) {
      goneAt = at;
    },
    disarm() {
      on = false;
    },
    active: () => on,
    shouldSuppress(now, deltaY, pageRan = false) {
      if (on && isNewGesture(now, deltaY, pageRan)) on = false;
      return on;
    },
  };
}

const guard = createMomentumGuard();
let listening = false;

// While armed, a short timer ticks. A late tick is a stalled page, whose queued
// momentum is still to come; enough ticks on time without a wheel event mean the
// gesture is over. The guard then goes away by itself, so the next scroll never
// meets a blocking listener that is removed under it.
export const TICK_MS = 30;
const TICK_LATE_MS = 30;
export const QUIET_TICKS = 5; // 150 ms, just over MOMENTUM_GAP_MS
let timer: ReturnType<typeof setTimeout> | undefined;
let tickDue = 0;
let quietTicks = 0;
let armedSince = 0;
let stalledUntil = -Infinity;
let lastWheelAt = 0;
let viewerGone = false;

function scheduleTick() {
  tickDue = performance.now() + TICK_MS;
  timer = setTimeout(tick, TICK_MS);
}

function tick() {
  const now = performance.now();
  if (now - tickDue > TICK_LATE_MS) {
    stalledUntil = now;
    quietTicks = 0;
  } else quietTicks += 1;
  if ((viewerGone && quietTicks >= QUIET_TICKS) || now - armedSince >= MOMENTUM_FAILSAFE_MS) stop();
  else scheduleTick();
}

function stop() {
  clearTimeout(timer);
  timer = undefined;
  guard.disarm();
  window.removeEventListener("wheel", onWheel, { capture: true });
  listening = false;
}

function onWheel(event: WheelEvent) {
  if (event.ctrlKey) return; // pinch is not scroll momentum
  const pageRan = stalledUntil < lastWheelAt && performance.now() - tickDue <= TICK_LATE_MS;
  lastWheelAt = event.timeStamp;
  quietTicks = 0;
  // timeStamp, not performance.now(): removing the viewer can stall the page,
  // and the events queued meanwhile would look like a pause in the gesture.
  if (guard.shouldSuppress(event.timeStamp, event.deltaY, pageRan)) event.preventDefault();
  else stop();
}

// Call when a trackpad swipe closes the viewer, with the last swipe event's
// timeStamp and deltaY.
export function suppressWheelMomentum(lastEventAt: number, lastDeltaY: number): void {
  guard.arm(lastEventAt, lastDeltaY);
  viewerGone = false;
  quietTicks = 0;
  stalledUntil = -Infinity;
  lastWheelAt = lastEventAt;
  armedSince = performance.now();
  clearTimeout(timer);
  scheduleTick();
  if (listening) return;
  listening = true;
  window.addEventListener("wheel", onWheel, { capture: true, passive: false });
}

// Call when something other than a swipe closes the viewer (Esc, the close
// button, Back), with its last wheel event: a swipe that did not close it can
// still have momentum running.
export function suppressOngoingWheel(lastEventAt: number, lastDeltaY: number): void {
  if (guard.active() || lastDeltaY === 0 || performance.now() - lastEventAt >= MOMENTUM_GAP_MS) return;
  suppressWheelMomentum(lastEventAt, lastDeltaY);
}

// Call when the viewer unmounts.
export function wheelMomentumViewerGone(): void {
  guard.viewerGone(performance.now());
  viewerGone = true;
  quietTicks = 0;
}

export function wheelMomentumActive(): boolean {
  return guard.active();
}
