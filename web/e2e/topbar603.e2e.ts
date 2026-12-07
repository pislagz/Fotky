import { mkdirSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";

// #603: the Mac viewer top bar keeps --size-toolbar-desktop and its padding
// on vertical photos too (a tall photo used to squeeze it as a flex item).
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/fix603";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "desktop viewer only");
});

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.locator("aside.sidebar").getByRole("button", { name: "Library" }).click();
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
}

/** Opens the first photo whose grid thumbnail has the wanted shape. */
async function openShape(page: Page, shape: "portrait" | "landscape"): Promise<boolean> {
  const cells = page.locator('[data-testid="library-cell"]');
  await expect(cells.first()).toBeVisible();
  await page.waitForFunction(
    () => [...document.querySelectorAll<HTMLImageElement>('[data-testid="library-cell"] img')].filter((i) => i.complete && i.naturalWidth > 0).length >= 6,
  );
  await page.waitForTimeout(500);
  const count = Math.min(await cells.count(), 80);
  for (let i = 0; i < count; i++) {
    const ok = await cells.nth(i).evaluate(
      (el, want) => {
        const img = el.querySelector("img");
        if (!img || !img.naturalWidth) return false;
        return want === "portrait" ? img.naturalHeight > img.naturalWidth : img.naturalWidth > img.naturalHeight;
      },
      shape,
    );
    if (!ok) continue;
    await cells.nth(i).dblclick();
    const viewer = page.getByTestId("desktop-viewer");
    await expect(viewer).toBeVisible();
    const img = viewer.locator("img.desktop-viewer__media").first();
    await expect(img).toBeVisible();
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
      .toBe(true);
    return true;
  }
  return false;
}

async function expectBarIntact(page: Page) {
  const m = await page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>(".desktop-viewer__topbar")!;
    const want = parseFloat(
      getComputedStyle(bar).getPropertyValue("--size-toolbar-desktop") ||
        getComputedStyle(document.documentElement).getPropertyValue("--size-toolbar-desktop"),
    );
    const probe = document.createElement("div");
    probe.style.height = "var(--size-toolbar-desktop)";
    document.body.appendChild(probe);
    const token = probe.getBoundingClientRect().height;
    probe.remove();
    const btn = bar.querySelector<HTMLElement>(".toolbar-button")!;
    const cs = getComputedStyle(bar);
    const r = btn.getBoundingClientRect();
    return {
      want: token || want,
      height: bar.getBoundingClientRect().height,
      padL: parseFloat(cs.paddingLeft),
      btnW: r.width,
      btnH: r.height,
      btnLeft: r.left - bar.getBoundingClientRect().left,
    };
  });
  expect(m.want).toBeGreaterThan(0);
  expect(m.height).toBeCloseTo(m.want, 1);
  expect(m.padL).toBeGreaterThan(0);
  expect(m.btnW).toBeCloseTo(m.btnH, 1);
  expect(m.btnH).toBeGreaterThan(20);
  expect(m.btnLeft).toBeGreaterThanOrEqual(m.padL - 0.5);
}

for (const size of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
]) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    for (const shape of ["portrait", "landscape"] as const) {
      test(`${shape} photo keeps the top bar size, Info closed and open`, async ({ page }) => {
        await signIn(page);
        expect(await openShape(page, shape)).toBe(true);
        await expectBarIntact(page);
        await page.getByTestId("desktop-viewer").getByRole("button", { name: "Info", exact: true }).click();
        await expect(page.getByTestId("viewer-info-panel")).toBeVisible();
        await expectBarIntact(page);
      });
    }
  });
}

test.describe("screenshots", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("portrait light, portrait dark with Info, landscape light", async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page);
    expect(await openShape(page, "portrait")).toBe(true);
    await page.screenshot({ path: `${SHOTS}/fix603-portrait-light.png` });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.getByTestId("desktop-viewer").getByRole("button", { name: "Info", exact: true }).click();
    await expect(page.getByTestId("viewer-info-panel")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/fix603-portrait-dark-info.png` });
    await page.getByTestId("desktop-viewer").getByRole("button", { name: "Back" }).click();
    await expect(page.getByTestId("desktop-viewer")).toHaveCount(0);
    await page.emulateMedia({ colorScheme: "light" });
    expect(await openShape(page, "landscape")).toBe(true);
    await page.screenshot({ path: `${SHOTS}/fix603-landscape-light.png` });
  });
});
