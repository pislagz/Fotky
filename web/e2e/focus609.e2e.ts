import { mkdirSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";

// #609: no blue focus frame on phone grid tiles; the desktop keyboard ring stays.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/fix609";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
}

const thumbsLoaded = (page: Page) =>
  page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll<HTMLImageElement>("img")].filter((i) => {
      const r = i.getBoundingClientRect();
      return r.width > 20 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    });
    return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0);
  });

test("phone grid tiles never show a focus frame", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone", "iPhone layout only");
  mkdirSync(SHOTS, { recursive: true });
  await signIn(page);
  const tiles = page.locator(".mobile-library__cell");
  await expect(tiles.first()).toBeVisible();
  await thumbsLoaded(page);

  const noRing = () =>
    page.evaluate(() => {
      const els = [...document.querySelectorAll<HTMLElement>(".mobile-library__cell-wrap, .mobile-library__cell")];
      const active = document.activeElement as HTMLElement | null;
      if (active) els.push(active);
      return els
        .filter((e) => e !== document.body)
        .map((e) => {
          const cs = getComputedStyle(e);
          return { cls: e.className, style: cs.outlineStyle, width: cs.outlineWidth, shadow: cs.boxShadow };
        })
        .filter((c) => !(c.style === "none" || c.width === "0px") || c.shadow !== "none");
    });

  await tiles.first().click();
  const viewer = page.getByTestId("mobile-viewer");
  await expect(viewer).toBeVisible();
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  // Worst case: focus lands on a tile, as a keyboard-modality focus restore would.
  await tiles.first().evaluate((el) => (el as HTMLElement).focus());
  await page.keyboard.press("Shift");
  expect(await noRing()).toEqual([]);
  for (let i = 0; i < 3; i++) await tiles.nth(i).evaluate((el) => (el as HTMLElement).focus());
  expect(await noRing()).toEqual([]);

  await page.setViewportSize({ width: 852, height: 393 });
  await page.setViewportSize({ width: 393, height: 852 });
  await thumbsLoaded(page);
  expect(await noRing()).toEqual([]);
  await tiles.first().evaluate((el) => (el as HTMLElement).focus());
  await page.screenshot({ path: `${SHOTS}/fix609-iphone-grid-after-close.png` });
});

test("desktop keyboard focus still shows the ring", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop layout only");
  mkdirSync(SHOTS, { recursive: true });
  await signIn(page);
  const cells = page.locator('[data-testid="library-cell"]');
  await expect(cells.first()).toBeVisible();
  await thumbsLoaded(page);
  await page.keyboard.press("Tab");
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => document.activeElement?.matches('[data-testid="library-cell"], .desktop-library__grid') ?? false)) break;
    await page.keyboard.press("Tab");
  }
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { cls: el.className, style: cs.outlineStyle, width: cs.outlineWidth, matches: el.matches(":focus-visible") };
  });
  expect(ring.matches).toBe(true);
  expect(ring.style).toBe("solid");
  expect(parseFloat(ring.width)).toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}/fix609-desktop-keyboard-ring.png` });
});
