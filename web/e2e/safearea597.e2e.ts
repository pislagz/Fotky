import { mkdirSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";

// #597: in the standalone iPhone PWA (viewport-fit=cover) the page draws under the
// status bar, so every screen's top bar and back button must start below
// env(safe-area-inset-top). Chromium cannot fake env(), so (like top414) the test
// sets --safe-top, which every screen reads.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const ADMIN = { username: "demo-admin", password: "demo-admin-pass-1" };
const INSET = 59; // iPhone 15/16 Pro class safe-area-inset-top
const SHOTS = process.env.SHOT_DIR ?? "e2e/screenshots/597";

test.use({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "iphone", "iPhone layout only");
  mkdirSync(SHOTS, { recursive: true });
  await page.addInitScript((px) => {
    document.addEventListener("DOMContentLoaded", () => document.documentElement.style.setProperty("--safe-top", `${px}px`));
  }, INSET);
});

/** Top edge of the highest visible control or heading on screen. */
async function highestControlTop(page: Page): Promise<{ top: number; what: string }> {
  return page.evaluate(() => {
    let best = { top: Infinity, what: "" };
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], h1, [role='heading']")) {
      // Headings carry their own padding for the inset, so measure the text; buttons are the tap target.
      let r = el.getBoundingClientRect();
      if (/^H1$/.test(el.tagName) || el.getAttribute("role") === "heading") {
        const range = document.createRange();
        range.selectNodeContents(el);
        r = range.getBoundingClientRect();
      }
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || r.bottom <= 0 || r.top >= 120) continue;
      if (r.top < best.top) best = { top: r.top, what: `${el.tagName}.${el.className} "${(el.textContent ?? "").trim().slice(0, 24)}"` };
    }
    return best;
  });
}

async function check(page: Page, name: string, scheme: string) {
  await page.waitForTimeout(400);
  const { top, what } = await highestControlTop(page);
  expect(top, `${name}: ${what} starts under the status bar`).toBeGreaterThanOrEqual(INSET);
  await page.screenshot({ path: `${SHOTS}/fix597-${name}-${scheme}.png` });
}

for (const scheme of ["light", "dark"] as const) {
  test(`user screens clear the status bar, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/");
    await page.getByLabel("Username").fill(USER.username);
    await page.getByLabel("Password").fill(USER.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.locator("[data-asset-id]").first()).toBeVisible();
    for (const path of ["/more", "/albums", "/people", "/places", "/hidden"]) {
      await page.goto(path);
      await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
      await check(page, `user${path.replace("/", "-")}`, scheme);
    }
  });

  test(`admin screens and person detail clear the status bar, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/admin");
    await page.getByLabel("Username").fill(ADMIN.username);
    await page.getByLabel("Password").fill(ADMIN.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("navigation", { name: "Admin sections" })).toBeVisible();
    for (const section of ["libraries", "people", "sharing", "devices", "activity", "settings"]) {
      await page.evaluate((s) => (window.location.hash = s), section);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await check(page, `admin-${section}`, scheme);
    }
    // Person detail: the pushed page hides the nav strip, so its back button is the top control.
    await page.evaluate((u) => (window.location.hash = `people/${u}`), USER.username);
    const back = page.getByRole("button", { name: /People/ }).first();
    await expect(back).toBeVisible();
    const box = (await back.boundingBox())!;
    expect(box.y, "person detail back button below the status bar").toBeGreaterThanOrEqual(INSET);
    await check(page, "admin-person-detail", scheme);
    // Library detail (second pushed page).
    await page.evaluate(() => (window.location.hash = "libraries/1"));
    await expect(page.locator(".admin-back").first()).toBeVisible();
    await check(page, "admin-library-detail", scheme);
  });
}
