// #432: the Safari toolbar / status-bar tint (theme-color) must equal the page
// background of the effective appearance. The static metas in index.html cover
// first paint; this keeps them in step with the real `--color-bg` token and
// re-reads it whenever the system appearance flips, so the two cannot drift.
const DARK_QUERY = "(prefers-color-scheme: dark)";

function toHex(rgb: string): string | null {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(rgb);
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
}

export function syncThemeColor(): void {
  const bg = toHex(getComputedStyle(document.documentElement).backgroundColor);
  if (bg === null) return;
  const dark = window.matchMedia(DARK_QUERY).matches;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    // Only the meta for the active scheme is read by the browser.
    const media = meta.getAttribute("media");
    if (!media || media.includes("dark") === dark) {
      meta.content = bg;
      // Safari re-reads the tint only when the element is (re)inserted, not
      // when `content` mutates. Needs a real-iPhone check (not testable here).
      const parent = meta.parentNode;
      if (parent) parent.replaceChild(meta, meta);
    }
  }
}

// #613: in the iPhone home-screen app, iOS 26+ does not use theme-color for the strip
// behind the clock. WebKit samples a fixed element at the top edge, only when a fixed
// element is added or removed, and a viewport-sized one (our `.shell--mobile`) never
// replaces a colour it already has (LocalFrameView::fixedContainerEdges). So the strip
// keeps the launch colour. A short-lived full-width bar is an ordinary candidate: adding
// it makes WebKit take its colour, and after removal the shell keeps that new colour.
const RESAMPLE_MS = 500;
let removeStrip: (() => void) | null = null;

export function resampleStatusBar(): void {
  if (!document.documentElement.classList.contains("is-standalone")) return;
  removeStrip?.();
  const strip = document.createElement("div");
  strip.className = "status-bar-sample";
  strip.setAttribute("aria-hidden", "true");
  document.body.appendChild(strip);
  const timer = window.setTimeout(() => removeStrip?.(), RESAMPLE_MS);
  removeStrip = () => {
    window.clearTimeout(timer);
    strip.remove();
    removeStrip = null;
  };
}

// #616: the strip behind the clock goes black with the photo-only viewer.
export function setImmersiveStatusBar(on: boolean): void {
  document.documentElement.classList.toggle("is-immersive", on);
  resampleStatusBar();
}

export function installThemeColor(): void {
  syncThemeColor();
  window.matchMedia(DARK_QUERY).addEventListener("change", () => {
    syncThemeColor();
    resampleStatusBar();
  });
  // The switch usually happens in Settings, with the app in the background, where
  // nothing is rendered and so nothing is sampled: sample again on return.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") resampleStatusBar();
  });
}
