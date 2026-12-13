import { type Page, expect, test } from "@playwright/test";

// #615: pinching in past fit shrinks the photo, and on release closes the viewer.
const USER = { username: "demo-user", password: "demo-user-pass-1" };

async function openPhoto(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  const library = page.locator("aside.sidebar").getByRole("button", { name: "Library" });
  if (await library.isVisible()) await library.click();
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
  await page.locator('[data-testid="library-cell"]').first().dblclick();
  const viewer = page.getByTestId("desktop-viewer");
  await expect(viewer).toBeVisible();
  await expect(viewer).not.toHaveAttribute("data-zoom", /.*/);
  await expect(page.locator(".viewer-still")).toBeVisible();
  return viewer;
}

// Sends the ctrl+wheel events 16 ms apart, then samples the photo's on-screen
// width every frame until the viewer is gone (or `ms` is over).
const pinch = (page: Page, deltas: number[], ms: number) =>
  page.evaluate(
    async ({ deltas, ms }) => {
      const stage = document.querySelector('[data-testid="desktop-viewer-stage"]')!;
      const still = document.querySelector(".viewer-still")!;
      const full = still.getBoundingClientRect().width;
      const during: number[] = [];
      for (const deltaY of deltas) {
        stage.dispatchEvent(new WheelEvent("wheel", { deltaY, ctrlKey: true, bubbles: true, cancelable: true, clientX: 600, clientY: 400 }));
        during.push(still.getBoundingClientRect().width / full);
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      const after: number[] = [];
      const start = performance.now();
      while (performance.now() - start < ms) {
        await new Promise(requestAnimationFrame);
        if (!still.isConnected) break;
        after.push(still.getBoundingClientRect().width / full);
      }
      return { during, after, closed: !still.isConnected };
    },
    { deltas, ms },
  );

test("pinching in past fit shrinks 1:1 and closes without a jump (#615)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop only");
  await openPhoto(page);
  const { during, after, closed } = await pinch(page, [6, 6, 6, 6, 6], 3000);
  during.forEach((scale, i) => expect(scale).toBeCloseTo(Math.exp(-0.06 * (i + 1)), 2));
  expect(closed).toBe(true);
  // From the released size down into the tile, never back up.
  for (let i = 1; i < after.length; i++) expect(after[i]).toBeLessThanOrEqual(after[i - 1] + 0.005);
  expect(after[after.length - 1]).toBeLessThan(0.5);
  await expect(page.getByTestId("desktop-viewer")).toHaveCount(0);
});

test("a small pinch-in springs back, and a ctrl + mouse wheel notch does nothing at fit (#615)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop only");
  await openPhoto(page);
  const small = await pinch(page, [3, 3, 3], 800);
  expect(small.closed).toBe(false);
  expect(small.after[small.after.length - 1]).toBeCloseTo(1, 3);
  const notch = await pinch(page, [100], 800);
  expect(notch.closed).toBe(false);
  expect(Math.min(...notch.during, ...notch.after)).toBeCloseTo(1, 3);
});
