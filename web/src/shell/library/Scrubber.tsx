import { type RefObject, useEffect, useRef } from "react";

// How long the handle stays after the last scroll, like iOS Photos.
export const SCRUBBER_IDLE_MS = 1200;
export const SCRUBBER_HANDLE_PX = 44;

// Handle top inside a track, linear over the whole scroll height.
export function handleTop(scrollTop: number, scrollable: number, track: number): number {
  const room = Math.max(0, track - SCRUBBER_HANDLE_PX);
  if (scrollable <= 0) return 0;
  return Math.min(room, Math.max(0, (scrollTop / scrollable) * room));
}

// The scrollTop a handle top stands for: the inverse of `handleTop`.
export function scrollTopAt(top: number, scrollable: number, track: number): number {
  const room = Math.max(0, track - SCRUBBER_HANDLE_PX);
  if (room <= 0) return 0;
  return Math.min(scrollable, Math.max(0, (top / room) * scrollable));
}

// #601: a thumb-sized scrubber for the phone grid. The native bar is a few
// pixels wide and reaches under the screen's rounded corners; this handle
// lives in a track that ends above the tab bar, fades in while the grid
// scrolls and out when idle, and maps linearly over the full grid height.
export default function Scrubber({ scrollRef, className = "" }: { scrollRef: RefObject<HTMLElement | null>; className?: string }) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    const track = trackRef.current;
    const handle = handleRef.current;
    if (!scroller || !track || !handle) return;
    let timer: number | undefined;
    let dragging = false;
    let grab = 0;

    const place = () => {
      const scrollable = scroller.scrollHeight - scroller.clientHeight;
      handle.style.transform = `translateY(${handleTop(scroller.scrollTop, scrollable, track.clientHeight)}px)`;
      return scrollable;
    };
    const setVisible = (visible: boolean) => {
      track.dataset.visible = visible ? "true" : "false";
    };
    const rest = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!dragging) setVisible(false);
      }, SCRUBBER_IDLE_MS);
    };
    const onScroll = () => {
      // A short list has nothing to scrub.
      if (place() < scroller.clientHeight / 2) return;
      setVisible(true);
      rest();
    };
    const move = (clientY: number) => {
      const scrollable = scroller.scrollHeight - scroller.clientHeight;
      const top = clientY - track.getBoundingClientRect().top - grab;
      scroller.scrollTop = scrollTopAt(top, scrollable, track.clientHeight);
    };
    const onDown = (event: PointerEvent) => {
      event.preventDefault();
      dragging = true;
      grab = event.clientY - handle.getBoundingClientRect().top;
      handle.setPointerCapture?.(event.pointerId);
      track.dataset.dragging = "true";
      window.clearTimeout(timer);
    };
    const onMove = (event: PointerEvent) => {
      if (dragging) move(event.clientY);
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      delete track.dataset.dragging;
      rest();
    };

    scroller.addEventListener("scroll", onScroll, { passive: true });
    handle.addEventListener("pointerdown", onDown);
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
    place();
    return () => {
      window.clearTimeout(timer);
      scroller.removeEventListener("scroll", onScroll);
      handle.removeEventListener("pointerdown", onDown);
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
    };
  }, [scrollRef]);

  return (
    <div ref={trackRef} className={`scrubber ${className}`.trim()} data-testid="scrubber-track" data-visible="false" aria-hidden="true">
      <div ref={handleRef} className="scrubber__handle" data-testid="scrubber-handle">
        <span className="scrubber__thumb" />
      </div>
    </div>
  );
}
