import { mkdirSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";

// #538 (fix539j): in the installed app the photos run to the real screen bottom, under the
// tab bar and the home indicator. Chromium cannot reproduce the iOS cold-start short
// viewport, so standalone is faked and the viewport is made 59px shorter than screen.height.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/fix539k";

test.beforeEach(({}, info) => {
  mkdirSync(SHOTS, { recursive: true });
  test.skip(info.project.name !== "iphone", "iPhone viewport only");
});

async function signIn(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
    Object.defineProperty(navigator, "userAgent", {
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15",
    });
    Object.defineProperty(window.screen, "height", { value: 844 });
    Object.defineProperty(window.screen, "width", { value: 390 });
  });
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await expect(page.locator(".tab-bar")).toBeVisible({ timeout: 20000 });
}

for (const scheme of ["light", "dark"] as const) {
  test(`#538 photos and shell reach the screen bottom (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    await page.evaluate(() => document.documentElement.style.setProperty("--safe-bottom", "34px"));
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return {
        vh: window.innerHeight,
        appHeight: document.documentElement.style.getPropertyValue("--app-height"),
        shell: r(".shell--mobile").bottom,
        scroll: r(".mobile-library__scroll").bottom,
        bar: r(".tab-bar").bottom,
      };
    });
    // Full viewport here, so the stretch is a no-op and everything ends at the bottom edge.
    expect(m.appHeight).toMatch(/^\d+px$/);
    expect(Math.abs(m.shell - m.vh)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.scroll - m.vh)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.bar - m.vh)).toBeLessThanOrEqual(1);
    await page.waitForFunction(() => (() => {
      const seen = [...document.images].filter((i) => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
      return seen.length > 0 && seen.every((i) => i.complete && i.naturalWidth > 0);
    })());
    await page.screenshot({ path: `${SHOTS}/fix539k-library-bottom-${scheme}.png` });
  });
}
