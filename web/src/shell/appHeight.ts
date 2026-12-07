// #418: iOS 26 standalone (home-screen) PWAs can report the viewport about one
// status-bar height (~59px) too short on a cold start, so every vh/dvh/
// fill-available layout ends above the real bottom edge and a black strip
// shows under the tab bar. Rotating fixes it. CSS cannot recover the missing
// height. #538: with the solid status bar the short viewport is the real one, so the
// screen-height stretch is gone and --app-height just mirrors the measured viewport
// (keyboard-aware).
// Approach follows rcarmo/piclaw docs/PWA.md. Only active on iOS standalone;
// Safari tabs, desktop and other platforms never get the variable.

export interface HeightInputs {
  standalone: boolean;
  innerHeight: number;
  clientHeight: number;
  /** `visualViewport.height`, or undefined where unsupported. */
  vvHeight?: number;
  screenWidth: number;
  screenHeight: number;
  portrait: boolean;
}

/** A visual viewport this much shorter than the layout viewport is the keyboard. */
const KEYBOARD_DELTA = 120;

/** Height to publish as `--app-height`, or null to leave CSS alone. */
export function computeAppHeight(i: HeightInputs): number | null {
  if (!i.standalone) return null;
  const layout = Math.max(i.innerHeight, i.clientHeight);
  const vv = i.vvHeight ?? layout;
  // On-screen keyboard: follow the visual viewport, never force full height.
  if (vv < layout - KEYBOARD_DELTA) return vv;
  // #538: the status bar is solid now (`default` / `black`), so the viewport legitimately
  // starts below it and is one status-bar height shorter than the screen. The #418 trick of
  // stretching to screen.height made the shell overflow the bottom and clip the tab bar, so
  // the measured viewport is used as is (the fixed inset:0 shell already fills it).
  return Math.max(layout, vv);
}

export function isIosStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone =
    nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return standalone && ios;
}

export function measureAppHeight(): number | null {
  return computeAppHeight({
    standalone: isIosStandalone(),
    innerHeight: window.innerHeight,
    clientHeight: document.documentElement.clientHeight,
    vvHeight: window.visualViewport?.height,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    portrait: window.matchMedia("(orientation: portrait)").matches,
  });
}

function apply(): void {
  const root = document.documentElement;
  const h = measureAppHeight();
  if (h === null) {
    root.style.removeProperty("--app-height");
    root.classList.remove("has-app-height");
  } else {
    root.style.setProperty("--app-height", `${Math.round(h)}px`);
    root.classList.add("has-app-height");
  }
}

export function installAppHeight(): void {
  if (!isIosStandalone()) return;
  apply();
  window.addEventListener("resize", apply);
  window.addEventListener("orientationchange", () => {
    apply();
    setTimeout(apply, 300);
  });
  window.visualViewport?.addEventListener("resize", apply);
  window.addEventListener("pageshow", apply);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) apply();
  });
  // The cold-start value settles late; re-check a few times.
  for (const ms of [100, 500, 1500]) setTimeout(apply, ms);
}
