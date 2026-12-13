// Pure maths for the Viewer's gestures (#214). No DOM, no React, so every
// threshold is unit-tested in gestures.test.ts and shared by the iPhone and
// desktop viewers.

export interface Point {
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}
export interface Sample extends Point {
  t: number;
}

// Thresholds from #214.
export const AXIS_LOCK_PX = 8;
export const PAGE_GAP_PX = 16;
export const PAGE_COMMIT_FRACTION = 0.15;
export const PAGE_COMMIT_VELOCITY = 0.25; // px/ms
export const DISMISS_DISTANCE_PX = 100;
export const DISMISS_VELOCITY = 0.6; // px/ms
export const DISMISS_FADE_PX = 300; // background reaches 0 here
export const DISMISS_MIN_SCALE = 0.8;
export const INFO_SETTLE_MS = 300;
// Info sheet release: a fast flick wins, otherwise the nearer detent.
export const INFO_FLICK_VELOCITY = 0.4; // px/ms
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 6;
export const DOUBLE_TAP_ZOOM = 2.5;
export const DOUBLE_TAP_MS = 300;
export const DOUBLE_TAP_SLOP_PX = 40;
// The photo must stay settled this long before the full-resolution original
// is requested; paging resets the clock, so fast paging never fetches it.
export const ORIGINAL_DWELL_MS = 350;
const VELOCITY_WINDOW_MS = 100;

// Motion. Local constants until the #206 motion tokens land on main; switch
// these to the tokens then.
export const PAGE_SETTLE_MS = 220;
export const PAGE_SETTLE_EASE = "cubic-bezier(0.25, 0.8, 0.3, 1)";
export const SPRING_BACK_MS = 250;
export const ZOOM_ANIM_MS = 250;
export const ORIGINAL_FADE_MS = 200;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

// iOS-style rubber band: the offset grows ever more slowly and never
// reaches `dimension`.
export function rubberBand(offset: number, dimension: number): number {
  if (offset <= 0 || dimension <= 0) return 0;
  return (1 - 1 / ((offset * 0.55) / dimension + 1)) * dimension;
}

// Finger offset of the page strip: free between items, rubber-banded
// against the first and last item.
export function pagingOffset(dx: number, hasPrev: boolean, hasNext: boolean, width: number): number {
  if (dx > 0 && !hasPrev) return rubberBand(dx, width);
  if (dx < 0 && !hasNext) return -rubberBand(-dx, width);
  return dx;
}

export type PageDecision = "prev" | "next" | "stay";

// Commit past 15 % of the width or faster than 0.25 px/ms (a short flick). Positive dx or
// velocity is a drag to the right, which shows the previous item.
export function pageDecision(
  dx: number,
  velocity: number,
  width: number,
  hasPrev: boolean,
  hasNext: boolean,
): PageDecision {
  const byDistance = Math.abs(dx) > width * PAGE_COMMIT_FRACTION;
  const byVelocity = Math.abs(velocity) > PAGE_COMMIT_VELOCITY && Math.abs(dx) >= AXIS_LOCK_PX;
  if (!byDistance && !byVelocity) return "stay";
  const direction = byVelocity && !byDistance ? Math.sign(velocity) : Math.sign(dx);
  if (direction > 0) return hasPrev ? "prev" : "stay";
  if (direction < 0) return hasNext ? "next" : "stay";
  return "stay";
}

// Strip translation in px for a settled page change.
export function pageTarget(decision: PageDecision, width: number): number {
  if (decision === "prev") return width + PAGE_GAP_PX;
  if (decision === "next") return -(width + PAGE_GAP_PX);
  return 0;
}

export interface DismissLook {
  scale: number;
  background: number; // 1 solid ... 0 transparent
}

export function dismissLook(dy: number): DismissLook {
  const progress = clamp(dy / DISMISS_FADE_PX, 0, 1);
  return { scale: 1 - (1 - DISMISS_MIN_SCALE) * progress, background: 1 - progress };
}

// `upwardVelocity` is px/ms, positive when the finger moves up.
export function infoSettles(progress: number, upwardVelocity: number): boolean {
  if (upwardVelocity > INFO_FLICK_VELOCITY) return true;
  if (upwardVelocity < -INFO_FLICK_VELOCITY) return false;
  return progress >= 0.4;
}

export function shouldDismiss(dy: number, velocity: number): boolean {
  if (dy > DISMISS_DISTANCE_PX) return true;
  return velocity > DISMISS_VELOCITY && dy >= AXIS_LOCK_PX;
}

export type Axis = "vertical" | "horizontal" | null;

// null until the finger has moved far enough to tell the axis.
export function lockAxis(dx: number, dy: number): Axis {
  if (Math.hypot(dx, dy) < AXIS_LOCK_PX) return null;
  return Math.abs(dy) > Math.abs(dx) ? "vertical" : "horizontal";
}

// px/ms over the last 100 ms of samples, per axis.
export function velocityOf(samples: Sample[]): Point {
  const last = samples[samples.length - 1];
  if (!last) return { x: 0, y: 0 };
  const first = samples.find((sample) => last.t - sample.t <= VELOCITY_WINDOW_MS) ?? last;
  const dt = last.t - first.t;
  if (dt <= 0) return { x: 0, y: 0 };
  return { x: (last.x - first.x) / dt, y: (last.y - first.y) / dt };
}

export function clampZoom(scale: number): number {
  return clamp(scale, ZOOM_MIN, ZOOM_MAX);
}

// While pinching the scale may overshoot the limits a little (at most 15 %
// below fit, half a step above the maximum) and settles back on release.
export function softZoom(scale: number): number {
  if (scale > ZOOM_MAX) return ZOOM_MAX + 0.5 * (1 - 1 / (1 + (scale - ZOOM_MAX)));
  if (scale < ZOOM_MIN) return ZOOM_MIN - 0.15 * (1 - 1 / (1 + (ZOOM_MIN - scale) * 3));
  return scale;
}

// Drawn size of an object-fit: contain image inside a box.
export function fitSize(natural: Size, box: Size): Size {
  if (natural.w <= 0 || natural.h <= 0) return box;
  const ratio = Math.min(box.w / natural.w, box.h / natural.h);
  return { w: natural.w * ratio, h: natural.h * ratio };
}

// #594: with Info open the photo covers the strip of screen above the sheet
// (iOS 27 Photos): the stage is moved so the photo's centre sits in the middle
// of that strip and enlarged just enough to fill it, cropping the overflow.
// `stage` is the stage's box on screen (`top` from the viewport top), `sheetTop`
// the sheet's top edge. The enlargement is capped so a panorama is not blown up
// beyond recognition; a capped photo leaves the plain background visible.
export const INFO_MAX_ZOOM = 3;
export function infoPhotoLayout(
  fit: Size,
  stage: Size & { top: number },
  sheetTop: number,
): { scale: number; ty: number } {
  const area = { w: stage.w, h: Math.max(1, sheetTop) };
  const cover = Math.max(area.w / Math.max(1, fit.w), area.h / Math.max(1, fit.h));
  return {
    scale: Math.min(INFO_MAX_ZOOM, Math.max(1, cover)),
    ty: area.h / 2 - (stage.top + stage.h / 2),
  };
}

// How far the zoomed image may be translated so its edge cannot leave the
// viewport. An axis where the image is smaller than the box cannot pan.
export function panBounds(scale: number, fit: Size, box: Size): Point {
  return {
    x: Math.max(0, (fit.w * scale - box.w) / 2),
    y: Math.max(0, (fit.h * scale - box.h) / 2),
  };
}

export function clampPan(pan: Point, bounds: Point): Point {
  return { x: clamp(pan.x, -bounds.x, bounds.x), y: clamp(pan.y, -bounds.y, bounds.y) };
}

// Translation that keeps the content under `focal` (relative to the box
// centre) fixed while the scale goes from `from` to `to`.
export function zoomAbout(pan: Point, from: number, to: number, focal: Point): Point {
  const k = to / from;
  return { x: focal.x - k * (focal.x - pan.x), y: focal.y - k * (focal.y - pan.y) };
}

export interface View {
  scale: number;
  x: number;
  y: number;
}

export const FIT: View = { scale: 1, x: 0, y: 0 };

// Double-tap / double-click: fit <-> 2.5x with the tapped point moved to the
// centre (clamped, so it cannot show empty space).
export function toggleZoom(view: View, focal: Point, fit: Size, box: Size): View {
  if (view.scale > ZOOM_MIN + 0.01) return FIT;
  const pan = clampPan(
    { x: -DOUBLE_TAP_ZOOM * focal.x, y: -DOUBLE_TAP_ZOOM * focal.y },
    panBounds(DOUBLE_TAP_ZOOM, fit, box),
  );
  return { scale: DOUBLE_TAP_ZOOM, ...pan };
}

// Pinch (touch) or ctrl+wheel (desktop) step: `scale` is the requested new
// scale, `focal` the pinch midpoint relative to the box centre.
export function zoomView(view: View, scale: number, focal: Point, fit: Size, box: Size): View {
  const next = softZoom(scale);
  const moved = zoomAbout(view, view.scale, next, focal);
  return { scale: next, ...clampPan(moved, panBounds(Math.max(next, ZOOM_MIN), fit, box)) };
}

// #616 iPhone pinch: the content under each finger stays under it, with no
// clamping or resistance while the fingers are down. Only the far ends are
// limited (a tiny photo, or past the maximum zoom); settleView tidies up on release.
export const PINCH_MIN = 0.5;
export function pinchView(start: View, ratio: number, from: Point, to: Point): View {
  const raw = start.scale * ratio;
  const scale = raw > ZOOM_MAX ? softZoom(raw) : Math.max(PINCH_MIN, raw);
  const followed = { x: start.x + to.x - from.x, y: start.y + to.y - from.y };
  return { scale, ...zoomAbout(followed, start.scale, scale, to) };
}

// #616: how far past the top edge of a zoomed photo the finger must pull before
// the close gesture takes over.
export const ZOOM_CLOSE_SLACK_PX = 48;

function panAxis(start: number, delta: number, bound: number, dimension: number): { at: number; over: number } {
  // A pan can begin outside the bounds (one finger left over from a pinch).
  const hi = Math.max(bound, start);
  const lo = Math.min(-bound, start);
  const raw = start + delta;
  if (raw > hi) return { at: hi + rubberBand(raw - hi, dimension), over: raw - hi };
  if (raw < lo) return { at: lo - rubberBand(lo - raw, dimension), over: raw - lo };
  return { at: raw, over: 0 };
}

// One-finger pan of a zoomed photo: 1:1 up to the photo's edge, then resisted.
// `pastTop` is the finger travel beyond the top edge (0 until it is reached).
export function panView(start: View, dx: number, dy: number, fit: Size, box: Size): { view: View; pastTop: number } {
  const bounds = panBounds(start.scale, fit, box);
  const x = panAxis(start.x, dx, bounds.x, box.w);
  const y = panAxis(start.y, dy, bounds.y, box.h);
  return { view: { scale: start.scale, x: x.at, y: y.at }, pastTop: Math.max(0, y.over) };
}

// After the fingers lift: back inside 1-6 and inside the pan bounds.
export function settleView(view: View, fit: Size, box: Size): View {
  const scale = clampZoom(view.scale);
  if (scale <= ZOOM_MIN) return FIT;
  return { scale, ...clampPan(view, panBounds(scale, fit, box)) };
}

// #267 desktop mouse drag at fit: the photo follows the mouse along the
// locked axis (down only, for dismiss) and on release pages or closes.
export const MOUSE_PAGE_DRAG_PX = 80;

export function fitDragView(delta: { dx: number; dy: number }): View {
  const axis = lockAxis(delta.dx, delta.dy);
  if (axis === "horizontal") return { scale: 1, x: delta.dx, y: 0 };
  if (axis === "vertical" && delta.dy > 0) return { scale: dismissLook(delta.dy).scale, x: 0, y: delta.dy };
  return FIT;
}

export function fitDragOutcome(delta: { dx: number; dy: number }, box: Size): "prev" | "next" | "close" | null {
  const axis = lockAxis(delta.dx, delta.dy);
  if (axis === "horizontal") {
    if (Math.abs(delta.dx) < Math.min(MOUSE_PAGE_DRAG_PX, box.w * PAGE_COMMIT_FRACTION)) return null;
    return delta.dx > 0 ? "prev" : "next";
  }
  if (axis === "vertical" && delta.dy > DISMISS_DISTANCE_PX) return "close";
  return null;
}

// #602: a two-finger trackpad swipe at fit is a drag by other means: the same
// look (fitDragView) and the same close threshold (shouldDismiss), but it only
// ever dismisses, so a sideways swipe leaves the photo alone.
export const WHEEL_GESTURE_GAP_MS = 120; // no wheel event for this long = fingers off
export function wheelFitView(delta: { dx: number; dy: number }): View {
  return lockAxis(delta.dx, delta.dy) === "horizontal" ? FIT : fitDragView(delta);
}

// Zoomed in, the same swipe pans. Once it has pulled this far past the photo's
// top edge it becomes the close swipe (as on the iPhone, #616).
export const ZOOM_EDGE_SLACK_PX = 48;

// How far a swipe has pulled past the top edge of a zoomed photo.
export interface EdgePull {
  past: number;
  sideways: number; // meanwhile; a mostly sideways swipe never closes
}
export const NO_PULL: EdgePull = { past: 0, sideways: 0 };

export function atTopEdge(view: View, fit: Size, box: Size): boolean {
  return view.y >= panBounds(view.scale, fit, box).y - 0.5;
}

// One wheel step of a zoomed photo: pans up to the edges; travel beyond the top
// edge goes into the pull, which has to be undone before the photo pans again.
// `counts` false (momentum) stops at the edge.
export function zoomedWheelStep(
  view: View,
  pull: EdgePull,
  move: { dx: number; dy: number },
  fit: Size,
  box: Size,
  counts: boolean,
): { view: View; pull: EdgePull } {
  const bounds = panBounds(view.scale, fit, box);
  const rawY = view.y + pull.past + move.dy;
  const past = counts ? Math.max(0, rawY - bounds.y) : 0;
  return {
    view: { scale: view.scale, ...clampPan({ x: view.x + move.dx, y: rawY }, bounds) },
    pull: past > 0 ? { past, sideways: pull.sideways + move.dx } : NO_PULL,
  };
}

export function pullCloses(pull: EdgePull): boolean {
  return pull.past > ZOOM_EDGE_SLACK_PX && pull.past > Math.abs(pull.sideways);
}

// The zoomed photo while it is pulled: resisted up to the slack, then following
// the fingers and shrinking exactly like the swipe at fit. `dy` is the travel
// since the close swipe took over.
export function pulledView(view: View, past: number, dy: number, box: Size): View {
  const k = dismissLook(dy).scale;
  return { scale: view.scale * k, x: view.x * k, y: view.y * k + rubberBand(past, box.h) + dy };
}

// Momentum shrinks steadily, fingers don't: true once a run of events has only
// been getting smaller, by a clear margin.
const COASTING_EVENTS = 4;
const COASTING_RATIO = 0.85;
export interface Coasting {
  from: number; // size at the start of the run
  last: number;
  events: number;
}
export const NOT_COASTING: Coasting = { from: 0, last: 0, events: 0 };

export function coastingStep(run: Coasting, size: number): Coasting {
  if (size > run.last) return { from: size, last: size, events: 0 };
  return { from: run.from, last: size, events: run.events + 1 };
}

export function isCoasting(run: Coasting): boolean {
  return run.events >= COASTING_EVENTS && run.last <= run.from * COASTING_RATIO;
}

// A flick only counts when it is a real swipe: events bunched into a few ms
// (timer jitter, coalesced delivery) would read as huge velocity over a tiny
// distance, so a short swipe must never close on speed alone.
export const WHEEL_FLICK_MIN_PX = 48;
export const WHEEL_FLICK_MIN_SPAN_MS = 25;

export function wheelVelocityY(samples: Sample[]): number {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last || last.t - first.t < WHEEL_FLICK_MIN_SPAN_MS) return 0;
  return velocityOf(samples).y;
}

export function wheelFitDismisses(delta: { dx: number; dy: number }, velocityY: number): boolean {
  if (lockAxis(delta.dx, delta.dy) !== "vertical") return false;
  return delta.dy > DISMISS_DISTANCE_PX || (velocityY > DISMISS_VELOCITY && delta.dy >= WHEEL_FLICK_MIN_PX);
}

// #615 desktop pinch past fit: the photo shrinks 1:1 about the stage centre.
// Released at or below PINCH_CLOSE_SCALE the viewer closes, else it springs back.
export const PINCH_CLOSE_SCALE = 0.85;
export const PINCH_OUT_MIN = 0.3;
// A ctrl+wheel pinch has no end event and looks like a smooth mouse wheel, so a
// close also needs this many shrinking events: one notch is one event.
export const PINCH_CLOSE_MIN_EVENTS = 3;

export function pinchOutView(scale: number): View {
  return { scale: clamp(scale, PINCH_OUT_MIN, ZOOM_MIN), x: 0, y: 0 };
}

// Wheel zoom: ctrl+wheel deltaY (trackpad pinch) to a scale factor.
export function wheelScale(scale: number, deltaY: number): number {
  return clampZoom(scale * Math.exp(-deltaY * 0.01));
}
