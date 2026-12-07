import { type Page, expect, test } from "@playwright/test";

// #602: a two-finger trackpad swipe down closes the open photo on the Mac
// layout, like click-and-drag down does. page.mouse.wheel sends wheel events;
// fingers down is negative deltaY (natural scrolling).
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/fix602";

async function openViewer(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.locator("aside.sidebar").getByRole("button", { name: "Library" }).click();
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
  const cell = page.locator('[data-testid="library-cell"]').nth(3);
  await expect(cell).toBeVisible();
  await cell.dblclick();
  await expect(page.getByTestId("desktop-viewer")).toBeVisible();
  // Let the open zoom finish and any momentum gap pass.
  await page.waitForTimeout(800);
}

// Playwright's wheel call can take 100+ ms in headless runs, longer than the
// gap that ends a swipe; queueing the steps without waiting keeps them close
// together, as a trackpad's ~60 Hz events are.
async function swipeDown(page: Page, steps: number, step: number) {
  const box = (await page.getByTestId("desktop-viewer-stage").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await Promise.all(Array.from({ length: steps }, () => page.mouse.wheel(0, -step)));
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme });

    test("swipe down closes, a short swipe snaps back", async ({ page }, info) => {
      test.skip(info.project.name !== "desktop", "Mac layout only");
      await openViewer(page);
      const viewer = page.getByTestId("desktop-viewer");

      await swipeDown(page, 2, 8);
      await page.waitForTimeout(400);
      await expect(viewer).toBeVisible();
      await expect(viewer.locator(".viewer-still")).toHaveCSS("transform", /matrix\(1, 0, 0, 1, 0, 0\)|none/);

      if (scheme === "light") {
        // Mid-swipe: a slow, steady swipe held in page time (about 70 px in 1.4 s,
        // under the close threshold) so the shot catches the photo pulled down
        // and the backdrop thinner.
        await page.evaluate(() => {
          const stage = document.querySelector('[data-testid="desktop-viewer-stage"]')!;
          const timer = window.setInterval(
            () => stage.dispatchEvent(new WheelEvent("wheel", { deltaY: -2, bubbles: true, cancelable: true })),
            40,
          );
          window.setTimeout(() => window.clearInterval(timer), 1400);
        });
        await page.waitForTimeout(1100);
        await page.screenshot({ path: `${SHOTS}/fix602-midswipe-light.png` });
        await page.waitForTimeout(700);
        await expect(viewer).toBeVisible();
        await page.waitForTimeout(400);
      }

      await swipeDown(page, 8, 25);
      await expect(viewer).toHaveCount(0, { timeout: 5000 });
      await expect(page.locator('[data-testid="library-cell"]').first()).toBeVisible();
      await page.waitForTimeout(300);
      if (scheme === "dark") await page.screenshot({ path: `${SHOTS}/fix602-grid-after-close-dark.png` });
    });
  });
}
