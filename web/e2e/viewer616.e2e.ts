import { mkdirSync } from "node:fs";
import { type CDPSession, type Page, expect, test } from "@playwright/test";

// #616: phone viewer with glass chrome, a photo-only state and 1:1 gestures,
// driven with real multi-touch events.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/616";

type P = { x: number; y: number };

async function open(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
  await page.locator("img.mobile-library__cell").nth(4).click();
  await expect(page.getByTestId("mobile-viewer")).toBeVisible();
  await page.waitForTimeout(900);
}

const touch = (cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", ...points: P[]) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, id) => ({ ...p, id })) });

async function swipe(cdp: CDPSession, from: P, to: P, steps = 10) {
  await touch(cdp, "touchStart", from);
  for (let i = 1; i <= steps; i++) {
    await touch(cdp, "touchMove", { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
  }
}

// Two frames first, so the last touch event has been delivered and painted.
const matrix = (page: Page, selector: string) =>
  page.locator(selector).evaluate(async (el) => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return { scale: m.a, x: m.e, y: m.f };
  });

for (const scheme of ["light", "dark"] as const) {
  test(`glass chrome, photo-only state, 1:1 gestures (${scheme})`, async ({ page }, info) => {
    test.skip(info.project.name === "desktop", "phone layout only");
    mkdirSync(SHOTS, { recursive: true });
    const shot = (name: string) => page.screenshot({ path: `${SHOTS}/${info.project.name}-${scheme}-${name}.png` });
    await page.emulateMedia({ colorScheme: scheme });
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const root = page.getByTestId("mobile-viewer");
    const { width, height } = page.viewportSize()!;
    const c = { x: width / 2, y: height / 2 };
    await shot("1-chrome");

    // Filmstrip and bars.
    const strip = (await page.getByTestId("viewer-filmstrip").boundingBox())!;
    const share = (await page.getByRole("button", { name: "Share" }).boundingBox())!;
    const pill = (await page.getByTestId("viewer-bar-pill").boundingBox())!;
    const title = (await page.getByTestId("viewer-title").boundingBox())!;
    expect(strip.height).toBe(38);
    const cell = (await page.locator('.mobile-viewer__filmstrip__item[data-selected="false"]').first().boundingBox())!;
    expect(cell.width).toBeCloseTo(28, 0);
    expect(strip.y + strip.height).toBeLessThanOrEqual(share.y);
    for (const capsule of [pill, title]) expect(Math.abs(capsule.x + capsule.width / 2 - c.x)).toBeLessThanOrEqual(1);

    // A horizontal drag moves the strip by exactly the finger's travel.
    const rest = await matrix(page, ".mobile-viewer__strip");
    await swipe(cdp, c, { x: c.x - 37, y: c.y });
    expect((await matrix(page, ".mobile-viewer__strip")).x - rest.x).toBeCloseTo(-37, 1);
    await touch(cdp, "touchMove", c);
    await page.waitForTimeout(150);
    await touch(cdp, "touchEnd");
    await page.waitForTimeout(400);

    // Pinch: the scale is the ratio of the finger distances, and the chrome goes.
    await touch(cdp, "touchStart", { x: c.x - 40, y: c.y }, { x: c.x + 40, y: c.y });
    for (let d = 50; d <= 120; d += 10) await touch(cdp, "touchMove", { x: c.x - d, y: c.y + 10 }, { x: c.x + d, y: c.y + 10 });
    const pinched = await matrix(page, ".mobile-viewer__page--current .viewer-still");
    expect(pinched.scale).toBeCloseTo(3, 2);
    expect(pinched.y).toBeCloseTo(10, 1);
    await touch(cdp, "touchEnd");
    await page.waitForTimeout(500);
    await expect(root).toHaveClass(/is-chrome-hidden/);
    await expect(root).toHaveCSS("background-color", /^(rgb\(0, 0, 0\)|color\(srgb 0 0 0\))$/);
    await shot("2-zoomed");

    // A tap while zoomed brings the chrome back; another hides it.
    await page.touchscreen.tap(c.x, c.y);
    await expect(root).not.toHaveClass(/is-chrome-hidden/);
    await page.waitForTimeout(300);
    expect((await matrix(page, ".mobile-viewer__page--current .viewer-still")).scale).toBeCloseTo(3, 2);
    await shot("3-zoomed-chrome");
    await page.touchscreen.tap(c.x, c.y);
    await expect(root).toHaveClass(/is-chrome-hidden/);

    // One ordinary pan down does not close; past the edge and the slack does.
    await swipe(cdp, { x: c.x, y: 100 }, { x: c.x, y: 130 });
    await page.waitForTimeout(150);
    await touch(cdp, "touchEnd");
    await page.waitForTimeout(400);
    await expect(root).toBeVisible();
    for (let i = 0; i < 3 && (await root.count()); i++) {
      await swipe(cdp, { x: c.x, y: 60 }, { x: c.x, y: height - 20 }, 20);
      if (i === 0) await shot("4-zoomed-pull");
      await touch(cdp, "touchEnd");
      await page.waitForTimeout(700);
    }
    await expect(root).toHaveCount(0);
  });
}
