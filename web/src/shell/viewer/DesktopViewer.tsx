import { suppressOngoingWheel, suppressWheelMomentum, wheelMomentumViewerGone } from "./wheelMomentumGuard";
import { flowBusy } from "../export/exportModel";
import { type CSSProperties, type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { AssetListItem } from "../../api";
import { assetAlt } from "../assetAlt";
import { Icon } from "../icons";
import { copyAssetLink } from "./download";
import { useLibraryShared } from "./librarySharing";
import DownloadMenu from "../export/DownloadMenu";
import ProgressRing from "../export/ProgressRing";
import TransferHud from "../export/TransferHud";
import { useDesktopTransfer } from "../export/useDesktopTransfer";
import { InfoCards } from "./InfoCards";
import { OriginalMissingNote, OriginalOutsideNote } from "./InfoRows";
import { useAssetDetailState } from "./useAssetDetail";
import { useViewerMedia } from "./useViewerMedia";
import { thumbnailFor, useFocusScope } from "./focusScope";
import { prefersReducedMotion, useDismiss } from "./useDismiss";
import { usePreloadNeighbours } from "./usePreloadNeighbours";
import ZoomSlider from "../ZoomSlider";
import { useZoomTransition } from "./useZoomTransition";
import { gridThumbUrl, previewThumbUrl } from "./mediaUrls";
import { ViewerStill } from "./ViewerStill";
import * as g from "./gestures";
import { type PinchKind, type TrackpadPinch, PINCH_SETTLE_MS, listenTrackpadPinch } from "../trackpadPinch";
import { type ZoomFrame, dragFrame, frameTransform, zoomedDragFrame } from "./zoomTransition";
import { formatShortPlaceName } from "./viewerInfo";
import { type ViewerTitle, formatDesktopTitle } from "./viewerTitle";
import { useChromeVisibility } from "./useChromeVisibility";
import { escapeStep, viewerKeyAction } from "./viewerKeys";
import { isControlTarget, isTypingTarget, shortcutAction } from "../shortcuts";

export interface ViewerProps {
  libraryId: number;
  items: AssetListItem[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  // #220: scroll the grid behind so this item's tile is on screen; called as
  // paging moves on, so the close zoom has a tile to land on.
  revealItem?: (id: string) => void;
  // #480: size of the whole current view (server count), and how many items
  // of it lie before items[0] (an oldest-first list loads from the newest end).
  total?: number | null;
  offset?: number;
}

// P1.16 desktop Viewer (no filmstrip, as in macOS Photos): double-click/wheel zoom with drag-to-pan,
// arrow keys and Esc, and a right-hand info panel (file name + size on top
// of the fields the mobile sheet shows). `items` is the Library view's own
// array -- Esc/arrows only ever move within it, so a hidden asset (P1.13)
// stays unreachable here exactly like it is from the grid.
const ZOOM_STEP = 0.5;

export default function DesktopViewer({ libraryId, items, index, onIndexChange, onClose: onCloseNow, revealItem, total, offset = 0 }: ViewerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const item = items[index];
  // #220: zoom from / back into the tile of the item being shown.
  const { zoomOut } = useZoomTransition({ rootRef, stageRef, item });
  // Which gesture started a close that has a `from` frame; the two leave the photo
  // in different states (see zoomOutFrom).
  const closeGesture = useRef<"swipe" | "pinch">("swipe");
  // #602: the backdrop colour as the drag left it, for the close fade to start from.
  const dragBackdrop = useRef<string | undefined>(undefined);
  const zoomOutFrom = (from?: ZoomFrame) => {
    const stage = stageRef.current;
    if (!from || !stage) return zoomOut(from);
    // #602: closeFromSwipe has already put the photo back to rest, and its offset
    // was never on the stage, so the stage measures at rest.
    if (closeGesture.current === "swipe") return zoomOut(from, { stageAtRest: true, backdropFrom: dragBackdrop.current });
    // #615: after a pinch-out the close starts from the shrunk photo. The shrink is
    // drawn on the photo, but the zoom measures and animates the stage, so hand it
    // over within one task (no paint in between). Without a zoom (null) the photo
    // stays shrunk and fades.
    stage.style.transform = frameTransform(from);
    const zoom = zoomOut(from);
    stage.style.transform = "";
    if (zoom) {
      flushSync(() => {
        setAnimating(false);
        setView(g.FIT);
      });
    }
    return zoom;
  };
  const { closing, dismiss } = useDismiss<ZoomFrame>(onCloseNow, zoomOutFrom);
  const onClose = useCallback(() => {
    suppressOngoingWheel(swipe.current.lastEventAt, swipe.current.lastDeltaY);
    dismiss();
  }, [dismiss]);
  const linkShared = useLibraryShared(libraryId);
  const { detail, failed: detailFailed } = useAssetDetailState(libraryId, item?.id ?? null);
  const lastTitle = useRef<ViewerTitle | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const media = useViewerMedia(libraryId, item, detail?.has_edited, detail?.original_outside_library === true);
  usePreloadNeighbours(libraryId, items, index);

  const [infoOpen, setInfoOpen] = useState(false);
  // Playing video: the top bar fades after 2.5 s without pointer movement.
  const [videoRunning, setVideoRunning] = useState(false);
  const chrome = useChromeVisibility(media.isVideo && media.videoPlaying && videoRunning);
  const [view, setView] = useState<g.View>(g.FIT);
  // #602: a zoomed photo pulled past its top edge: how it is drawn meanwhile
  // (`view` keeps the zoom it springs back to) and the close swipe's travel.
  const [pulled, setPulled] = useState<{ view: g.View; dy: number } | null>(null);
  const [animating, setAnimating] = useState(false);
  // #286: a page change slides (the neighbour follows the photo) for
  // PAGE_SETTLE_MS before the index moves; arrows and drags wait until then.
  const [paging, setPaging] = useState(false);
  const pageTimer = useRef<number | null>(null);
  const scale = view.scale;
  const dragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  // D59: the grid behind is inert while the Viewer is open, and focus goes
  // back to the thumbnail it was opened from.
  const openedFromId = useRef(item?.id);
  const shownId = useRef(item?.id);
  shownId.current = item?.id;
  // The tile the close zoom lands on; the opener's if that one is gone.
  useFocusScope(rootRef, { restoreTo: () => thumbnailFor(shownId.current) ?? thumbnailFor(openedFromId.current) });

  const revealRef = useRef(revealItem);
  revealRef.current = revealItem;
  const firstItem = useRef(true);
  useEffect(() => {
    if (!item?.id) return;
    if (firstItem.current) firstItem.current = false;
    else revealRef.current?.(item.id);
  }, [item?.id]);

  useEffect(() => {
    dropPull();
    setView(g.FIT);
    setAnimating(false);
    setPaging(false);
    setVideoRunning(false);
  }, [item?.id]);

  useEffect(
    () => () => {
      if (pageTimer.current !== null) window.clearTimeout(pageTimer.current);
    },
    [],
  );

  // Slide the strip the rest of the way, then move the index in the same
  // batch that recentres it. Reduced motion: switch at once, no slide.
  function commitPage(direction: "prev" | "next", width: number) {
    const nextIndex = direction === "next" ? index + 1 : index - 1;
    if (prefersReducedMotion()) {
      setAnimating(false);
      setView(g.FIT);
      onIndexChange(nextIndex);
      return;
    }
    setPaging(true);
    setView({ scale: 1, x: g.pageTarget(direction, width), y: 0 });
    pageTimer.current = window.setTimeout(() => {
      pageTimer.current = null;
      setPaging(false);
      setView(g.FIT);
      onIndexChange(nextIndex);
    }, g.PAGE_SETTLE_MS);
  }

  // Window-level, not the root div's onKeyDown: clicking the video play
  // button unmounts it, which drops focus to <body>, and a div-level
  // handler stops receiving keydowns once that happens. A window listener
  // keeps Esc/arrows working regardless of where focus lands, and it never
  // doubles up with DesktopLibrary's grid shortcuts -- those live on the
  // grid's own onKeyDown, which only fires while the grid itself holds focus.
  useEffect(() => {
    function onWindowKeyDown(event: KeyboardEvent) {
      const action = viewerKeyAction(event, document.fullscreenElement);
      if (pageTimer.current !== null) return;
      if (action === "close") {
        if (escapeStep({ infoOpen, viewerOpen: true, hasSelection: false }) === "close-info") setInfoOpen(false);
        else onClose();
      } else if (action === "prev" && index > 0) {
        onIndexChange(index - 1);
      } else if (action === "next" && index < items.length - 1) {
        onIndexChange(index + 1);
      }
    }
    window.addEventListener("keydown", onWindowKeyDown);
    return () => window.removeEventListener("keydown", onWindowKeyDown);
  }, [index, items.length, onClose, onIndexChange, infoOpen]);

  // #217: Space, Cmd Up and Cmd [ close; Cmd I toggles Info. Capture phase +
  // preventDefault, so the grid and the shell don't also act on the key.
  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      const shortcut = shortcutAction(event);
      const space = event.key === " " && !event.metaKey && !event.ctrlKey && !event.altKey && !isControlTarget(event.target);
      if (space || shortcut === "up" || shortcut === "back") {
        event.preventDefault();
        onClose();
      } else if (shortcut === "info") {
        event.preventDefault();
        setInfoOpen((value) => !value);
      }
    }
    window.addEventListener("keydown", onShortcut, true);
    return () => window.removeEventListener("keydown", onShortcut, true);
  }, [onClose]);

  useEffect(() => {
    if (scale > 1.01) media.requestOriginal();
  }, [scale, media]);

  // Stage geometry (the still is centred in the stage and fills it, drawn
  // object-fit: contain), falling back to the window where layout is absent.
  function geometry() {
    const rect = stageRef.current?.getBoundingClientRect();
    const box = { w: rect?.width || window.innerWidth, h: rect?.height || window.innerHeight };
    const centre = { x: (rect?.left ?? 0) + box.w / 2, y: (rect?.top ?? 0) + box.h / 2 };
    const fit = g.fitSize({ w: item?.width ?? 0, h: item?.height ?? 0 }, box);
    return { box, centre, fit };
  }

  // Another gesture takes the photo over from a pull past the edge.
  function dropPull() {
    const st = swipe.current;
    if (!st.closing && st.pull.past === 0) return;
    if (st.timer !== null) window.clearTimeout(st.timer);
    st.timer = null;
    st.spent = true;
    st.closing = false;
    st.pull = g.NO_PULL;
    setPulled(null);
  }

  // A pinch takes over from a swipe still waiting for its release, whose timer
  // would otherwise close the photo or snap it to fit under the fingers.
  function stopSwipe() {
    dropPull();
    const st = swipe.current;
    if (st.timer === null) return;
    window.clearTimeout(st.timer);
    st.timer = null;
    if (viewRef.current.scale <= 1) st.spent = true; // at fit: its momentum must not drag on
  }

  // Top-bar zoom: about the stage centre, through the same zoomView the wheel uses.
  function setZoom(next: number) {
    const { box, fit } = geometry();
    const scaleTo = g.clampZoom(next);
    dropPull();
    setAnimating(false);
    setView(scaleTo <= g.ZOOM_MIN ? g.FIT : g.zoomView(viewRef.current, scaleTo, { x: 0, y: 0 }, fit, box));
  }

  function toggleZoom(event: MouseEvent) {
    const { box, centre, fit } = geometry();
    dropPull();
    setAnimating(!prefersReducedMotion());
    setView((value) => g.toggleZoom(value, { x: event.clientX - centre.x, y: event.clientY - centre.y }, fit, box));
  }

  // #457/#615: trackpad pinch (ctrl+wheel, or Safari gesture events) zooms
  // about the pointer, 1:1 with the fingers: every event is applied in full and
  // drawn at once (flushSync), with no easing. The flush also keeps viewRef
  // current when several events arrive within one frame.
  // Below fit the photo keeps shrinking with the fingers; settlePinch decides on
  // release. A mouse wheel notch stops at fit, so it can never start a close.
  const pinchOut = useRef<{ events: number; timer: number | null }>({ events: 0, timer: null });
  function onPinch({ factor, clientX, clientY }: TrackpadPinch, kind: PinchKind) {
    if (pageTimer.current !== null || closing || rootRef.current?.dataset.zoomClosing === "1") return;
    clearPinchTimer();
    const { box, centre, fit } = geometry();
    const from = viewRef.current;
    let scaleTo = Math.min(g.ZOOM_MAX, from.scale * factor);
    if (scaleTo < g.ZOOM_MIN && (kind === "notch" || dragRef.current)) scaleTo = g.ZOOM_MIN;
    const focal = { x: clientX - centre.x, y: clientY - centre.y };
    flushSync(() => {
      stopSwipe();
      setAnimating(false);
      setView(scaleTo <= g.ZOOM_MIN ? g.pinchOutView(scaleTo) : g.zoomView(from, scaleTo, focal, fit, box));
    });
    if (scaleTo >= g.ZOOM_MIN) {
      pinchOut.current.events = 0;
      return;
    }
    if (kind === "gesture") {
      pinchOut.current.events = g.PINCH_CLOSE_MIN_EVENTS; // never a mouse wheel
      return;
    }
    if (factor < 1) pinchOut.current.events += 1;
    // ctrl+wheel has no end event: a short silence is the release.
    pinchOut.current.timer = window.setTimeout(() => settlePinchRef.current(), PINCH_SETTLE_MS);
  }
  function clearPinchTimer() {
    if (pinchOut.current.timer !== null) window.clearTimeout(pinchOut.current.timer);
    pinchOut.current.timer = null;
  }
  function settlePinch() {
    clearPinchTimer();
    const { events } = pinchOut.current;
    pinchOut.current.events = 0;
    const shrunk = viewRef.current.scale;
    if (shrunk >= g.ZOOM_MIN || dragRef.current || closing || rootRef.current?.dataset.zoomClosing === "1") return;
    if (shrunk <= g.PINCH_CLOSE_SCALE && events >= g.PINCH_CLOSE_MIN_EVENTS) {
      closeGesture.current = "pinch";
      dismiss(dragFrame({ x: 0, y: 0 }, shrunk));
      return;
    }
    setAnimating(!prefersReducedMotion());
    setView(g.FIT);
  }
  const onPinchRef = useRef(onPinch);
  onPinchRef.current = onPinch;
  const settlePinchRef = useRef(settlePinch);
  settlePinchRef.current = settlePinch;
  useEffect(() => clearPinchTimer, []);
  // Added natively (not onWheel) because React's wheel listener is passive and
  // cannot stop the browser zooming the whole page. Attached once, not per
  // render: the listener holds Safari's running scale for the whole gesture.
  const hasItem = item !== undefined;
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    return listenTrackpadPinch(
      stage,
      (pinch, kind) => onPinchRef.current(pinch, kind),
      () => settlePinchRef.current(),
    );
  }, [hasItem]);

  // #602: two-finger trackpad swipe. At fit it drags the photo like the mouse
  // does (down closes); zoomed in it pans, and pulling on past the top edge
  // turns into the same close swipe. Native + non-passive so the browser
  // never scrolls/overscrolls behind it. A swipe is a run of wheel events with
  // gaps under WHEEL_GESTURE_GAP_MS. macOS "natural" scrolling (the default)
  // reports fingers-down as negative deltaY, so the signs are flipped.
  const swipe = useRef({
    live: false, // false until a quiet gap: leftover momentum from before open is ignored
    last: performance.now(),
    lastEventAt: 0, // the last event's own timeStamp, for the momentum guard
    lastDeltaY: 0,
    dx: 0,
    dy: 0,
    spent: false, // dismiss has started: the momentum tail is ignored
    closing: false, // zoomed in: the pull past the edge has become the close swipe
    pull: g.NO_PULL,
    fromEdge: false, // the swipe began with the photo at its top edge
    coasting: g.NOT_COASTING,
    samples: [] as g.Sample[],
    timer: null as number | null,
  });
  // Hand the photo to the close zoom where the fingers left it: the zoom starts
  // from that offset and the media goes back to rest in the same commit, so
  // the stage's animation is the only thing moving it (no offset left over to
  // land low and jump when the Viewer unmounts).
  const closeFromSwipe = () => {
    const { x, y, scale: s } = viewRef.current;
    const { box } = geometry();
    const st = swipe.current;
    const from = st.closing
      ? zoomedDragFrame(g.pulledView(viewRef.current, st.pull.past, st.dy, box), box)
      : dragFrame({ x, y }, s);
    suppressWheelMomentum(swipe.current.lastEventAt, swipe.current.lastDeltaY);
    // The reset below drops the drag's thinned inline backdrop; read it first
    // or the close fade would start from the full colour (a visible jump up).
    dragBackdrop.current = rootRef.current ? getComputedStyle(rootRef.current).backgroundColor : undefined;
    // flushSync: outside a React event handler the reset would otherwise commit
    // after the zoom's first frame, drawing the offset twice for a frame.
    flushSync(() => {
      setAnimating(false);
      setView(g.FIT);
      setPulled(null);
    });
    closeGesture.current = "swipe";
    dismiss(from);
  };
  const swipeHandler = useRef<(event: WheelEvent) => void>(() => {});
  swipeHandler.current = (event) => {
    if (event.ctrlKey || event.deltaMode !== 0) return; // pinch is listenTrackpadPinch's
    event.preventDefault();
    // The close zoom is flying: a late momentum event after a stall must not
    // start a new drag on the photo it is carrying.
    if (closing || rootRef.current?.dataset.zoomClosing === "1") return;
    const st = swipe.current;
    const now = performance.now();
    if (now - st.last >= g.WHEEL_GESTURE_GAP_MS) {
      st.live = true;
      st.spent = false;
      st.dx = 0;
      st.dy = 0;
      st.samples = [];
      st.closing = false;
      st.pull = g.NO_PULL;
      st.coasting = g.NOT_COASTING;
      const { box, fit } = geometry();
      st.fromEdge = g.atTopEdge(viewRef.current, fit, box);
    }
    st.last = now;
    st.lastEventAt = event.timeStamp;
    st.lastDeltaY = event.deltaY;
    // #615: the photo is shrunk by a pinch that has not settled yet; stray scroll
    // events as the fingers lift must not drag it.
    const { events, timer: settling } = pinchOut.current;
    if (viewRef.current.scale < g.ZOOM_MIN && (events > 0 || settling !== null)) st.spent = true;
    if (!st.live || st.spent || pageTimer.current !== null || endDragRef.current) return;
    if (st.timer !== null) window.clearTimeout(st.timer);
    st.timer = window.setTimeout(() => {
      st.timer = null;
      const zoomed = viewRef.current.scale > 1;
      if (st.spent || (zoomed && !st.closing && st.pull.past === 0)) return;
      const dismiss = (!zoomed || st.closing) && g.wheelFitDismisses({ dx: st.dx, dy: st.dy }, g.wheelVelocityY(st.samples));
      st.spent = true;
      if (dismiss) {
        closeFromSwipe();
        return;
      }
      setAnimating(!prefersReducedMotion());
      if (zoomed) setPulled(null);
      else setView(g.FIT);
    }, g.WHEEL_GESTURE_GAP_MS);
    const { box, fit } = geometry();
    const zoomed = viewRef.current.scale > 1;
    if (zoomed && !st.closing) {
      // Momentum of a pan that only now reaches the edge stops there: closing
      // takes fingers. A swipe that began at the edge counts whole, as at fit.
      st.coasting = g.coastingStep(st.coasting, Math.hypot(event.deltaX, event.deltaY));
      const counts = st.fromEdge || !g.isCoasting(st.coasting);
      const next = g.zoomedWheelStep(viewRef.current, st.pull, { dx: -event.deltaX, dy: -event.deltaY }, fit, box, counts);
      const { x, y } = viewRef.current;
      // Nothing to move (momentum at the edge): leave a spring back running.
      if (next.view.x === x && next.view.y === y && next.pull.past === 0 && st.pull.past === 0) return;
      setAnimating(st.pull.past > 0 && !counts && !prefersReducedMotion());
      st.pull = next.pull;
      viewRef.current = next.view; // several events can arrive before a render
      setView(next.view);
      setPulled(next.pull.past > 0 ? { view: g.pulledView(next.view, next.pull.past, 0, box), dy: 0 } : null);
      if (g.pullCloses(next.pull)) {
        st.closing = true;
        st.dx = 0;
        st.dy = 0;
        st.samples = [{ x: 0, y: 0, t: now }];
      }
      return;
    }
    st.dx -= event.deltaX;
    st.dy -= event.deltaY;
    st.samples.push({ x: st.dx, y: st.dy, t: now });
    setAnimating(false);
    if (zoomed) {
      // Pushed back up: the photo is at its edge again, still being pulled.
      if (st.dy < 0) {
        st.closing = false;
        st.pull = { past: Math.max(0, st.pull.past + st.dy), sideways: 0 };
        st.dy = 0;
      }
      const view = g.pulledView(viewRef.current, st.pull.past, st.dy, box);
      setPulled(st.pull.past > 0 ? { view, dy: st.dy } : null);
      if (!st.closing) return;
    } else setView(g.wheelFitView({ dx: st.dx, dy: st.dy }));
    if (g.wheelFitDismisses({ dx: st.dx, dy: st.dy }, 0) && st.dy > g.DISMISS_DISTANCE_PX) {
      // Past the threshold mid-swipe: close now rather than ride the momentum.
      if (st.timer !== null) window.clearTimeout(st.timer);
      st.timer = null;
      st.spent = true;
      closeFromSwipe();
    }
  };
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const listener = (event: WheelEvent) => swipeHandler.current(event);
    stage.addEventListener("wheel", listener, { passive: false });
    return () => {
      stage.removeEventListener("wheel", listener);
      const st = swipe.current;
      if (st.timer !== null) window.clearTimeout(st.timer);
      // Back and route changes unmount without dismissing first.
      suppressOngoingWheel(st.lastEventAt, st.lastDeltaY);
      wheelMomentumViewerGone();
    };
  }, []);

  // #267: the drag follows the mouse on the window, so leaving the stage
  // mid-drag still pans (clamped at the edge) instead of freezing the photo.
  const endDragRef = useRef<(() => void) | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => () => endDragRef.current?.(), []);

  function onMediaMouseDown(event: MouseEvent) {
    if (event.button !== 0 || pageTimer.current !== null) return;
    if (viewRef.current.scale < g.ZOOM_MIN) return; // #615: a pinch-out is still settling
    event.preventDefault();
    dropPull();
    setAnimating(false);
    endDragRef.current?.();
    const atFit = scale <= 1;
    dragRef.current = { startX: event.clientX, startY: event.clientY, panX: view.x, panY: view.y };
    let last = { dx: 0, dy: 0 };
    // At fit the hand only closes once the mouse moves, so a click or a
    // double-click to zoom never flashes it.
    if (!atFit) setDragging(true);
    const onMove = (move: globalThis.MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      last = { dx: move.clientX - drag.startX, dy: move.clientY - drag.startY };
      if (atFit) {
        if (g.lockAxis(last.dx, last.dy)) setDragging(true);
        const dragged = g.fitDragView(last);
        // Rubber band against the first and last photo.
        const x = g.pagingOffset(dragged.x, index > 0, index < items.length - 1, geometry().box.w);
        setView({ ...dragged, x });
        return;
      }
      const { box, fit } = geometry();
      const pan = g.clampPan({ x: drag.panX + last.dx, y: drag.panY + last.dy }, g.panBounds(viewRef.current.scale, fit, box));
      setView({ scale: viewRef.current.scale, ...pan });
    };
    const end = (up?: globalThis.MouseEvent | FocusEvent) => {
      if (atFit && (last.dx !== 0 || last.dy !== 0)) {
        const { box } = geometry();
        const outcome = up?.type === "mouseup" ? g.fitDragOutcome(last, box) : null;
        if (outcome === "prev" && index > 0) commitPage("prev", box.w);
        else if (outcome === "next" && index < items.length - 1) commitPage("next", box.w);
        else {
          // Spring back (or hand over to the close zoom, which starts from here).
          setAnimating(!prefersReducedMotion() && outcome !== "close");
          setView(g.FIT);
          if (outcome === "close") onClose();
        }
      }
      dragRef.current = null;
      endDragRef.current = null;
      setDragging(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", end);
      window.removeEventListener("blur", end);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", end);
    window.addEventListener("blur", end);
    endDragRef.current = end;
  }

  const transfer = useDesktopTransfer(libraryId);
  const outside = detail?.original_outside_library;

  function handleDownload(unmodified = false) {
    if (outside) return;
    transfer.download([item], unmodified ? { unmodified } : { version: detail?.has_edited ? "edited" : "original" });
  }

  function handleCopyLink() {
    void copyAssetLink(libraryId, item.id);
  }

  if (!item) return null;
  const slide = paging ? `transform ${g.PAGE_SETTLE_MS}ms ${g.PAGE_SETTLE_EASE}` : undefined;
  // Horizontal offset of the neighbouring photos: they ride along with a fit
  // drag, and stay parked off-stage while zoomed.
  const pageX = scale <= 1 ? view.x : 0;
  const neighbourStyle = (side: -1 | 1): CSSProperties => ({
    transform: `translateX(calc(${side * 100}% + ${side * g.PAGE_GAP_PX}px + ${pageX}px))`,
    transition: slide ?? (animating ? `transform ${g.SPRING_BACK_MS}ms ease-out` : undefined),
  });
  const drawn = pulled?.view ?? view;
  const mediaTransform: CSSProperties = {
    transform: `translate(${drawn.x}px, ${drawn.y}px) scale(${drawn.scale})`,
    transition: slide ?? (animating ? `transform ${g.ZOOM_ANIM_MS}ms ease-out` : undefined),
    // #257: open hand when there is something to pan, closed while the button
    // is held, the plain arrow at fit (no click-to-zoom, only double-click).
    cursor: dragging ? "grabbing" : scale > 1 ? "grab" : "default",
  };
  // The backdrop thins as the photo is pulled down (mouse drag or swipe).
  const pullDown = pulled ? pulled.dy : scale <= 1 && !paging ? view.y : 0;
  const backdrop = g.dismissLook(pullDown).background;
  // Videos do not zoom, but they shrink with a pinch-out like a photo.
  const videoTransform: CSSProperties = {
    transform: scale < g.ZOOM_MIN ? `scale(${scale})` : undefined,
    transition: animating ? mediaTransform.transition : undefined,
  };
  const isFull = media.showingOriginal || media.wantsOriginal;
  const alt = assetAlt({ ...item, title: detail?.title });
  const stillSrc = media.showingOriginal ? media.showOriginalSrc : media.wantsOriginal ? media.originalSrc : media.previewSrc;
  const stillOnError = media.showingOriginal || media.wantsOriginal ? media.onOriginalError : undefined;
  // #396: the detail resets to null on every page, so a title built from it
  // would flip place -> date-only -> place while stepping fast. Keep the last
  // resolved title until the new asset's detail lands, then swap in place.
  const loaded = detail !== null || detailFailed;
  const fresh = formatDesktopTitle({
    place: detail ? formatShortPlaceName(detail) : "",
    dateCreated: detail?.date_created ?? item.date ?? null,
    index: index + offset,
    total: Math.max(total ?? 0, items.length + offset),
  });
  // #408: a title is never empty. Until this asset's detail lands, and when
  // the computed one has no line 1 (no place and no usable date), keep the
  // last non-empty title, and as a last resort a neutral word.
  let title: ViewerTitle = fresh;
  if (!loaded && lastTitle.current) title = lastTitle.current;
  if (!title.primary.trim()) title = lastTitle.current ?? { primary: item.is_video ? "Video" : "Photo", secondary: fresh.secondary };
  if (loaded && title.primary.trim()) lastTitle.current = title;

  return (
    <div
      className={`desktop-viewer${closing ? " is-closing" : ""}${dragging ? " is-dragging" : ""}`}
      data-testid="desktop-viewer"
      data-index={index}
      ref={rootRef}
      tabIndex={-1}
      onMouseMove={chrome.reveal}
      style={backdrop < 1 ? { background: `color-mix(in srgb, var(--color-viewer-bg) ${Math.round(backdrop * 100)}%, transparent)` } : undefined}
    >
      <div className={`desktop-viewer__topbar${chrome.hidden ? " is-chrome-hidden" : ""}`}>
        <div className="desktop-viewer__topbar-left">
          <button type="button" className="toolbar-button desktop-viewer__back" onClick={onClose} aria-label="Back">
            <Icon name="chevron" size={16} className="icon-flip" />
          </button>
          <ZoomSlider
            min={g.ZOOM_MIN}
            max={g.ZOOM_MAX}
            step={0.01}
            value={Math.max(g.ZOOM_MIN, scale)}
            onChange={setZoom}
            onStep={(direction) => setZoom(scale + direction * ZOOM_STEP)}
            testId="viewer-zoom-slider"
          />
        </div>
        <div className="desktop-viewer__title" data-testid="viewer-title">
          <span className="desktop-viewer__title-primary">{title.primary}</span>
          {title.secondary && <span className="desktop-viewer__title-secondary">{title.secondary}</span>}
        </div>
        <div className="desktop-viewer__topbar-right">
          {linkShared && (
            <button type="button" className="toolbar-button" onClick={handleCopyLink} aria-label="Copy Link">
              <Icon name="link" size={16} />
            </button>
          )}
          {transfer.caps.share && (
            <button
              type="button"
              className="toolbar-button"
              onClick={() => void transfer.share([item])}
              disabled={!!outside || flowBusy(transfer.flow.state)}
              aria-label="Share"
            >
              {transfer.shareBusy ? <ProgressRing fraction={null} className="zip-ring" label="Share progress" /> : <Icon name="share" size={16} />}
            </button>
          )}
          <DownloadMenu
            disabled={!!outside || flowBusy(transfer.flow.state)}
            hasEdited={!!detail?.has_edited}
            ring={transfer.downloadBusy ? <ProgressRing fraction={transfer.flowFraction} className="zip-ring" label="Download progress" /> : undefined}
            onDownload={() => handleDownload()}
            onDownloadUnmodified={() => handleDownload(true)}
            onExportToFolder={transfer.caps.folder ? () => void transfer.exportToFolder([item]) : undefined}
          />
          {detail?.has_edited && (
            <button
              type="button"
              className="toolbar-button"
              aria-pressed={media.showingOriginal}
              onClick={() => media.toggleShowOriginal()}
              aria-label="Show Original"
            >
              <Icon name="original" size={16} filled={media.showingOriginal} />
            </button>
          )}
          <button
            type="button"
            className="toolbar-button"
            aria-pressed={infoOpen}
            onClick={() => setInfoOpen((value) => !value)}
            aria-label="Info"
          >
            <Icon name="info" size={16} filled={infoOpen} />
          </button>
        </div>
      </div>
      <div className="desktop-viewer__content">
      <div className="desktop-viewer__main">
        <div
          className="desktop-viewer__stage"
          data-testid="desktop-viewer-stage"
          ref={stageRef}
        >
          {media.isVideo ? (
            media.videoPlaying ? (
              <video className="desktop-viewer__media" src={media.originalSrc} controls style={videoTransform}
                autoPlay
                onPlay={() => setVideoRunning(true)}
                onPause={() => setVideoRunning(false)}
                onEnded={() => setVideoRunning(false)}
                ref={videoRef}
                data-testid="viewer-video"
              />
            ) : (
              <button type="button" className="desktop-viewer__play-button" style={videoTransform} onClick={() => media.startVideo()} aria-label="Play video">
                <img className="desktop-viewer__media" src={media.previewSrc} alt={assetAlt({ ...item, title: detail?.title })} />
                <Icon name="play" size={56} className="mobile-viewer__play-icon" />
              </button>
            )
          ) : media.isLivePhoto ? (
            <div
              className="desktop-viewer__media-wrap"
              onMouseEnter={() => media.startLive()}
              onMouseLeave={() => media.stopLive()}
            >
              {media.livePlaying ? (
                <video
                  className="desktop-viewer__media"
                  src={media.liveVideoSrc}
                  style={videoTransform}
                  autoPlay
                  muted
                  loop
                  playsInline
                  data-testid="viewer-live-video"
                />
              ) : (
                <ViewerStill
                  imgClassName="desktop-viewer__media"
                  stillSrc={stillSrc}
                  previewSrc={media.previewSrc}
                  placeholderSrc={gridThumbUrl(libraryId, item.id)}
                  isFull={isFull}
                  alt={alt}
                  transform={mediaTransform}
                  onDoubleClick={toggleZoom}
                  onMouseDown={onMediaMouseDown}
                  onLoad={media.onPreviewLoaded}
                  onError={stillOnError}
                />
              )}
              <Icon name="livephoto" size={18} className="mobile-viewer__live-badge" />
            </div>
          ) : (
            <ViewerStill
              imgClassName="desktop-viewer__media"
              stillSrc={stillSrc}
              previewSrc={media.previewSrc}
              placeholderSrc={gridThumbUrl(libraryId, item.id)}
              isFull={isFull}
              alt={alt}
              transform={mediaTransform}
              onDoubleClick={toggleZoom}
              onMouseDown={onMediaMouseDown}
              onLoad={media.onPreviewLoaded}
              onError={stillOnError}
            />
          )}
          {(["prev", "next"] as const).map((side) => {
            const other = items[index + (side === "prev" ? -1 : 1)];
            return (
              other && (
                <div key={side} className="desktop-viewer__neighbour" style={neighbourStyle(side === "prev" ? -1 : 1)} aria-hidden>
                  <img className="desktop-viewer__media" src={previewThumbUrl(libraryId, other.id)} alt="" draggable={false} />
                </div>
              )
            );
          })}
          <OriginalOutsideNote outside={detail?.original_outside_library} className="viewer-outside-banner" />
        </div>
      </div>
      {infoOpen && (
        <div className="desktop-viewer__info-panel" data-testid="viewer-info-panel">
          <OriginalMissingNote available={detail?.original_available} className="viewer-info-note desktop-viewer__info-note" />
          <InfoCards detail={detail} />
        </div>
      )}
      </div>
      <TransferHud flow={transfer.flow} layout="desktop" />
    </div>
  );
}
