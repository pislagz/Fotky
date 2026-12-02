import { type RefObject, useEffect, useRef } from "react";

// On iPhone a tap on a photo sometimes reaches the page as touchstart and
// touchend but is never turned into a click: measured on a device, a tap made
// right after stopping a flicked list with another tap got its touch events
// and no mousedown, mouseup or click. Photos opened only on click, so that tap
// did nothing and a second one was needed. Here a touch on a tile that stays
// put opens it when the finger lifts. The click iOS may still send afterwards
// is cancelled (preventDefault on touchend), so a tap never acts twice.
// A tap that only stops a gliding list is not affected: iOS delivers no
// touch events for it at all.
export const TAP_SLOP_PX = 10;
export const TAP_MAX_MS = 500;

type Start = { x: number; y: number; at: number; top: number; id: string };

function tileOf(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest("[data-asset-id]") : null;
}

export function watchTouchTaps(
  element: HTMLElement,
  onTap: (assetId: string) => void,
  now: () => number = () => performance.now(),
): () => void {
  let start: Start | null = null;

  const onTouchStart = (event: TouchEvent) => {
    start = null;
    if (event.touches.length !== 1) return;
    const tile = tileOf(event.target);
    const id = tile?.getAttribute("data-asset-id");
    if (!tile || !id || !element.contains(tile)) return;
    const touch = event.touches[0];
    start = { x: touch.clientX, y: touch.clientY, at: now(), top: element.scrollTop, id };
  };

  const onTouchMove = (event: TouchEvent) => {
    if (!start) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || !touch || Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > TAP_SLOP_PX) {
      start = null;
    }
  };

  const onTouchEnd = (event: TouchEvent) => {
    const began = start;
    start = null;
    if (!began || event.touches.length > 0) return;
    // A handler on the way up already claimed this touch: a Select-mode swipe
    // cancels its touchend, and a short one is still inside the tap slop.
    if (event.defaultPrevented) return;
    const touch = event.changedTouches[0];
    if (!touch || Math.hypot(touch.clientX - began.x, touch.clientY - began.y) > TAP_SLOP_PX) return;
    // A press-and-hold is not a tap, and a list that moved under the finger was a scroll.
    if (now() - began.at > TAP_MAX_MS) return;
    if (Math.abs(element.scrollTop - began.top) > 1) return;
    if (tileOf(event.target)?.getAttribute("data-asset-id") !== began.id) return;
    if (event.cancelable) event.preventDefault();
    onTap(began.id);
  };

  const onTouchCancel = () => {
    start = null;
  };

  // The release is judged on the document, after the list's own listeners
  // (swipe-select is added when Select mode turns on, so after this one).
  const doc = element.ownerDocument;
  element.addEventListener("touchstart", onTouchStart, { passive: true });
  element.addEventListener("touchmove", onTouchMove, { passive: true });
  doc.addEventListener("touchend", onTouchEnd, { passive: false });
  element.addEventListener("touchcancel", onTouchCancel, { passive: true });
  return () => {
    element.removeEventListener("touchstart", onTouchStart);
    element.removeEventListener("touchmove", onTouchMove);
    doc.removeEventListener("touchend", onTouchEnd);
    element.removeEventListener("touchcancel", onTouchCancel);
  };
}

export function useTouchTap(scrollRef: RefObject<HTMLElement | null>, onTap: (assetId: string) => void): void {
  const latest = useRef(onTap);
  latest.current = onTap;
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    return watchTouchTaps(element, (id) => latest.current(id));
  }, [scrollRef]);
}
