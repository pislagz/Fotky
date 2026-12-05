import { type Page, expect, test } from "@playwright/test";

// #548/#554 round 2: iPhone sheet drag + animated close, desktop Info pane under
// the top bar in grid and photo view, and the Esc order. Shots go to
// e2e/screenshots/info-sheet-561/ (gitignored).
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = "e2e/screenshots/info-sheet-561";
const DETAIL = {
  original_filename: "IMG_0031.HEIC",
  date_created: "2026-12-01T15:45:00",
  width: 3024,
  height: 4032,
  original_filesize: 4_300_000,
  place: "Męcinka - Pomocne",
  camera_make: "Apple",
  camera_model: "iPhone 14 Pro",
  lens_model: "Telephoto Camera — 77 mm ƒ2.8",
  focal_length: 77,
  aperture: 2.8,
  shutter_speed: 0.01,
  iso: 640,
  exposure_bias: 0,
  albums: ["Family"],
};

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
}

async function prepare(page: Page, scheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
  await page.route(/\/api\/libraries\/\d+\/assets\/[^/?]+$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), ...DETAIL } });
  });
  await signIn(page);
}

const progress = (page: Page) =>
  page.getByTestId("mobile-viewer").evaluate((el) => Number((el as HTMLElement).style.getPropertyValue("--info-p") || 0));

for (const scheme of ["light", "dark"] as const) {
  test(`iPhone sheet follows the finger and closes animated (${scheme})`, async ({ page, isMobile }, info) => {
    test.skip(!isMobile || info.project.name === "small");
    await prepare(page, scheme);
    await page.getByRole("tab", { name: "All Photos", exact: true }).click();
    await page.locator(".mobile-library__cell").nth(4).tap();
    await expect(page.getByTestId("mobile-viewer")).toBeVisible();
    await page.waitForTimeout(800);

    // A real touch drag over CDP: up 1:1, held half way, then released.
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, y: number) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 195, y }] });
    await touch("touchStart", 700);
    for (let y = 700; y >= 560; y -= 20) await touch("touchMove", y);
    const mid = await progress(page);
    expect(mid).toBeGreaterThan(0.15);
    expect(mid).toBeLessThan(0.6);
    await touch("touchMove", 440);
    expect(await progress(page)).toBeGreaterThan(mid);
    await touch("touchEnd", 440);
    await expect(page.getByTestId("viewer-info-sheet")).toBeVisible();
    await expect.poll(() => progress(page)).toBe(1);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/iphone-sheet-${scheme}.png` });

    // Pull the cards down: follows the finger, release below half closes with a slide.
    await touch("touchStart", 400);
    for (let y = 400; y <= 800; y += 20) await touch("touchMove", y);
    expect(await progress(page)).toBeLessThan(0.6);
    await touch("touchEnd", 800);
    await expect(page.getByTestId("viewer-info-sheet")).toBeVisible(); // still mounted: animating
    await expect(page.getByTestId("viewer-info-sheet")).toHaveCount(0);
    await expect(page.getByTestId("mobile-viewer")).toBeVisible();
    await cdp.detach();
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`desktop Info pane sits under the top bar, grid and photo (${scheme}), Esc order`, async ({ page, isMobile }, info) => {
    test.skip(isMobile || info.project.name !== "desktop");
    await prepare(page, scheme);
    const cells = page.locator('[data-testid="library-cell"]');
    await cells.nth(2).click();

    // Grid: pane is in the body row, below the toolbar.
    await page.getByRole("button", { name: "Info", exact: true }).click();
    const gridPane = page.getByTestId("library-info-panel");
    await expect(gridPane).toBeVisible();
    await expect(page.getByTestId("info-card-date")).toBeVisible();
    const toolbar = (await page.getByRole("button", { name: "Info", exact: true }).boundingBox())!;
    const gp = (await gridPane.boundingBox())!;
    expect(gp.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height - 1);
    expect(gp.height).toBeLessThan(page.viewportSize()!.height - toolbar.y - toolbar.height);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/desktop-grid-${scheme}.png` });

    // Esc 1: pane closes, selection stays. Esc 2: selection clears.
    await page.keyboard.press("Escape");
    await expect(gridPane).toHaveCount(0);
    await expect(page.getByTestId("selection-count")).toContainText("selected");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("selection-count")).not.toContainText("selected");

    // Photo view: pane under the viewer's bar; Esc closes pane, then photo.
    await cells.nth(2).dblclick();
    await expect(page.getByTestId("desktop-viewer")).toBeVisible();
    await page.mouse.move(700, 450);
    await page.getByLabel("Info", { exact: true }).click();
    const pane = page.getByTestId("viewer-info-panel");
    await expect(pane).toBeVisible();
    const bar = (await page.locator(".desktop-viewer__topbar").boundingBox())!;
    const pb = (await pane.boundingBox())!;
    expect(pb.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
    expect(bar.width).toBeGreaterThan(page.viewportSize()!.width - 300);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/desktop-photo-${scheme}.png` });
    await page.keyboard.press("Escape");
    await expect(pane).toHaveCount(0);
    await expect(page.getByTestId("desktop-viewer")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("desktop-viewer")).toHaveCount(0);

    // Pane never opened: one Esc closes the photo.
    await cells.nth(2).dblclick();
    await expect(page.getByTestId("desktop-viewer")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("desktop-viewer")).toHaveCount(0);
  });
}
