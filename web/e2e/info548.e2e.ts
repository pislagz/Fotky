import { type Page, expect, test } from "@playwright/test";

// #548/#554: Info sheet (iPhone) and in-window Info panel (desktop 1440x900)
// for a photo with rich EXIF and one with little data. The detail response is
// patched in the browser; the demo library has no EXIF. Shots: 548b-*.png.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = "e2e/screenshots";

const RICH = {
  original_filename: "IMG_0031.HEIC",
  date_created: "2026-12-01T15:45:00",
  width: 3024,
  height: 4032,
  original_filesize: 4_300_000,
  latitude: 50.9,
  longitude: 16.1,
  place: "Męcinka - Pomocne",
  camera_make: "Apple",
  camera_model: "iPhone 14 Pro",
  lens_model: "Telephoto Camera — 77 mm ƒ2.8",
  focal_length: 77,
  aperture: 2.8,
  shutter_speed: 3.2,
  iso: 640,
  exposure_bias: 0.1,
  albums: ["Family"],
};
const LITTLE = {
  original_filename: "scan.png",
  latitude: null,
  longitude: null,
  place: null,
  place_address: null,
  place_offline: null,
  camera_make: null,
  camera_model: null,
  lens_model: null,
  focal_length: null,
  aperture: null,
  shutter_speed: null,
  iso: null,
  exposure_bias: null,
  width: null,
  height: null,
  original_filesize: null,
  albums: [],
  people: [],
};

async function patchDetail(page: Page, patch: Record<string, unknown>) {
  await page.route(/\/api\/libraries\/\d+\/assets\/[^/?]+$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), ...patch } });
  });
}

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
}

for (const [name, patch] of [
  ["rich", RICH],
  ["little", LITTLE],
] as const) {
  test(`info ${name}`, async ({ page, isMobile }, info) => {
    test.skip(info.project.name === "small");
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await patchDetail(page, patch);
    await signIn(page);
    if (isMobile) {
      await page.getByRole("tab", { name: "All Photos", exact: true }).click();
      await page.locator(".mobile-library__cell").nth(4).tap();
      await expect(page.getByTestId("mobile-viewer")).toBeVisible();
      await page.getByRole("button", { name: "Info", exact: true }).click();
      await expect(page.getByTestId("viewer-info-sheet")).toBeVisible();
      await expect(page.getByTestId("info-card-date")).toBeVisible();
      // #548b: no close button and no drawer; the photo is shown above the cards.
      await expect(page.getByLabel("Close info")).toHaveCount(0);
      const stage = (await page.getByTestId("mobile-viewer-stage").boundingBox())!;
      const cards = (await page.getByTestId("info-card-date").boundingBox())!;
      expect(stage.y).toBeLessThan(5);
      expect(stage.height).toBeLessThan(page.viewportSize()!.height * 0.5);
      expect(cards.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
      expect(await page.locator(".mobile-viewer__info-sheet").evaluate((el) => getComputedStyle(el).position)).not.toBe("absolute");
    } else {
      await page.locator('[data-testid="library-cell"]').nth(2).dblclick();
      await expect(page.getByTestId("desktop-viewer")).toBeVisible();
      await page.mouse.move(700, 450);
      await page.getByLabel("Info", { exact: true }).click();
      await expect(page.getByTestId("viewer-info-panel")).toBeVisible();
      await expect(page.getByTestId("info-card-date")).toBeVisible();
    }
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/548b-${info.project.name}-${name}.png` });
  });
}

// #548b: mid-slide frame (motion allowed) and the dismiss gestures.
test("info slides the photo up (mid-slide) and a tap on the photo closes it", async ({ page, isMobile }, info) => {
  test.skip(!isMobile || info.project.name === "small");
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
  await patchDetail(page, RICH);
  await signIn(page);
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
  await page.locator(".mobile-library__cell").nth(4).tap();
  await expect(page.getByTestId("mobile-viewer")).toBeVisible();
  await page.waitForTimeout(800);
  const open = page.getByRole("button", { name: "Info", exact: true });
  await open.evaluate((el) => {
    document.documentElement.style.setProperty("--dur-slide", "1200ms");
    (el as HTMLElement).click();
  });
  await page.waitForTimeout(60);
  await page.screenshot({ path: `${SHOTS}/548b-${info.project.name}-midslide.png` });
  await page.waitForTimeout(1200);
  await expect(page.getByTestId("info-card-date")).toBeVisible();
  await page.touchscreen.tap(100, 80);
  await expect(page.getByTestId("viewer-info-sheet")).toHaveCount(0);
  await expect(page.getByTestId("mobile-viewer")).toBeVisible();
});
