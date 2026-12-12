import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installThemeColor, resampleStatusBar, syncThemeColor } from "./themeColor";

describe("syncThemeColor (#432)", () => {
  afterEach(() => {
    document.head.innerHTML = "";
    document.documentElement.removeAttribute("style");
  });

  it("writes the page background into the active theme-color meta only", () => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#111" media="(prefers-color-scheme: light)">' +
      '<meta name="theme-color" content="#222" media="(prefers-color-scheme: dark)">';
    document.documentElement.style.backgroundColor = "rgb(255, 255, 255)";
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {} })) as never;
    syncThemeColor();
    const [light, dark] = [...document.querySelectorAll<HTMLMetaElement>("meta")];
    expect(light.content).toBe("#ffffff");
    expect(dark.content).toBe("#222");
  });

  it("re-inserts the active meta so Safari re-reads it", () => {
    document.head.innerHTML = '<meta name="theme-color" content="#111" media="(prefers-color-scheme: dark)">';
    const meta = document.querySelector("meta") as HTMLMetaElement;
    document.documentElement.style.backgroundColor = "rgb(0, 0, 0)";
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {} })) as never;
    syncThemeColor();
    expect(meta.content).toBe("#000000");
    expect(meta.isConnected).toBe(true);
  });
});

describe("status bar re-sample in the home-screen app (#613)", () => {
  const strips = () => document.querySelectorAll(".status-bar-sample");
  let flip: () => void = () => {};
  const realMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.useFakeTimers();
    document.documentElement.classList.add("is-standalone");
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      addEventListener: (_: string, fn: () => void) => (flip = fn),
    })) as never;
  });

  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.documentElement.classList.remove("is-standalone");
    window.matchMedia = realMatchMedia;
  });

  it("adds a strip on a Light/Dark switch, then removes it", () => {
    installThemeColor();
    expect(strips()).toHaveLength(0);
    flip();
    expect(strips()).toHaveLength(1);
    vi.advanceTimersByTime(500);
    expect(strips()).toHaveLength(0);
  });

  it("samples again when the app returns to the foreground, not when it leaves", () => {
    installThemeColor();
    const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(strips()).toHaveLength(0);
    state.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(strips()).toHaveLength(1);
  });

  it("a second switch replaces the strip and restarts its timer", () => {
    resampleStatusBar();
    const first = strips()[0];
    vi.advanceTimersByTime(300);
    resampleStatusBar();
    expect(strips()).toHaveLength(1);
    expect(strips()[0]).not.toBe(first);
    vi.advanceTimersByTime(300);
    expect(strips()).toHaveLength(1);
    vi.advanceTimersByTime(200);
    expect(strips()).toHaveLength(0);
  });

  it("does nothing in a normal browser tab", () => {
    document.documentElement.classList.remove("is-standalone");
    resampleStatusBar();
    expect(strips()).toHaveLength(0);
  });

  it("the strip meets WebKit's sampling rules and stays invisible and untappable", () => {
    const css = readFileSync(join(__dirname, "shell.css"), "utf8");
    const rule = /\.status-bar-sample \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/position: fixed;\s*top: 0;\s*left: 0;\s*right: 0;/);
    expect(Number(/[^-]height: (\d+)px/.exec(rule)?.[1])).toBeGreaterThan(10);
    expect(rule).toContain("background-color: var(--color-bg);");
    expect(rule).toContain("background-clip: text;");
    expect(rule).toContain("pointer-events: none;");
    expect(rule).not.toMatch(/opacity|visibility|backdrop-filter/);
  });
});
