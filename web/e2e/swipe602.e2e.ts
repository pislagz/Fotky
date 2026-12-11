import { type Page, expect, test } from "@playwright/test";

// #602: a two-finger trackpad swipe down closes the open photo on the Mac
// layout, like click-and-drag down does. page.mouse.wheel sends wheel events;
// fingers down is negative deltaY (natural scrolling).
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/fix605f";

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

// Momentum: macOS keeps sending decaying wheel events after the fingers lift.
// They must not scroll the grid that reappears; a fresh gesture later must.
test("momentum after swipe-close leaves the grid where it was", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Mac layout only");
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.locator("aside.sidebar").getByRole("button", { name: "Library" }).click();
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
  const cell = page.locator('[data-testid="library-cell"]').nth(3);
  await expect(cell).toBeVisible();
  const scrollTop = () => page.getByTestId("desktop-library-grid").evaluate((el) => el.scrollTop);
  // The grid settles (scroll to the newest end) shortly after the cells appear.
  await cell.dblclick();
  await expect(page.getByTestId("desktop-viewer")).toBeVisible();
  await page.waitForTimeout(800);
  // The position the photo opened from (Playwright's click may scroll the tile first).
  const before = await scrollTop();

  // The whole gesture in page time at 60 Hz: 8 swipe events (closes the photo)
  // then a 20-event decaying momentum tail. Headless Playwright wheel calls are
  // too slow and uneven to model a trackpad, and untrusted events never scroll,
  // so the assertions are that the tail is cancelled once the viewer is gone
  // (the guard's job) and that the grid has not moved.
  await page.evaluate(() => {
    const w = window as unknown as { __tail: { t: number; gone: boolean; prevented: boolean }[] };
    w.__tail = [];
    document.addEventListener("wheel", (e) =>
      w.__tail.push({ t: Math.round(performance.now()), gone: !document.querySelector('[data-testid="desktop-viewer"]'), prevented: e.defaultPrevented }),
    );
  });
  await page.evaluate(async () => {
    const deltas: number[] = Array(8).fill(-25);
    let d = -40;
    for (let i = 0; i < 20; i++) {
      deltas.push(d);
      d *= 0.82;
    }
    for (const deltaY of deltas) {
      const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2) ?? document.body;
      at.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 16));
    }
  });
  await expect(page.getByTestId("desktop-viewer")).toHaveCount(0, { timeout: 5000 });
  await page.waitForTimeout(300);
  expect(Math.abs((await scrollTop()) - before)).toBeLessThanOrEqual(1);
  const seen = await page.evaluate(() => (window as unknown as { __tail: { t: number; gone: boolean; prevented: boolean }[] }).__tail);
  expect(seen.length).toBe(28);
  // Once the guard has cancelled an event, every next event within its gap must
  // be cancelled too. (Headless frames can stall longer than the gap, which a
  // trackpad's steady stream never does; a stall legitimately ends the guard.)
  let engaged = false;
  let leaked = 0;
  seen.forEach((e, i) => {
    if (i > 0 && e.t - seen[i - 1].t >= 150) engaged = false;
    if (!e.gone) return;
    if (e.prevented) engaged = true;
    else if (engaged) leaked++;
  });
  expect(leaked).toBe(0);
  await page.screenshot({ path: `${SHOTS}/fix605c-grid-after-close.png` });

  // A new gesture after the momentum has ended scrolls the grid.
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 300);
  await expect.poll(scrollTop).toBeGreaterThan(before + 50);
});

// #602 round b: a real scroll that starts right after the momentum tail must
// not be eaten by the guard. Synthetic wheel events never scroll, so the check
// is that the new gesture's events are not cancelled while the tail's were.
test("a fresh scroll right after the momentum tail is not suppressed", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Mac layout only");
  await openViewer(page);
  const scrollTop = () => page.getByTestId("desktop-library-grid").evaluate((el) => el.scrollTop);
  await page.evaluate(() => {
    const w = window as unknown as { __seen: { phase: string; gone: boolean; prevented: boolean }[]; __phase: string };
    w.__seen = [];
    w.__phase = "swipe";
    document.addEventListener("wheel", (e) =>
      w.__seen.push({ phase: w.__phase, gone: !document.querySelector('[data-testid="desktop-viewer"]'), prevented: e.defaultPrevented }),
    );
  });
  await page.evaluate(async () => {
    const w = window as unknown as { __phase: string };
    const fire = async (deltaY: number, phase: string) => {
      w.__phase = phase;
      const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2) ?? document.body;
      at.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 0));
    };
    // The guard and the swipe handler read performance.now(). Real 16 ms timers
    // stall on a loaded machine (gaps over the guard's 70 ms end it early), so
    // the swipe and tail run on a virtual 60 Hz clock: deterministic whatever
    // the load. The real clock is restored before waiting for the viewer.
    const realNow = performance.now.bind(performance);
    let virtual = realNow();
    performance.now = () => virtual;
    try {
      for (let i = 0; i < 8; i++) {
        virtual += 16;
        await fire(-25, "swipe");
      }
      let d = -40;
      for (let i = 0; i < 6; i++) {
        virtual += 16;
        await fire(d, "tail");
        d *= 0.8;
      }
    } finally {
      performance.now = realNow;
    }
    // Wait (bounded, rAF) until the close animation has removed the viewer, so
    // the fresh events always land on the grid regardless of machine load.
    const t0 = realNow();
    while (document.querySelector('[data-testid="desktop-viewer"]') && realNow() - t0 < 1500) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    // New gesture right after the close: opposite direction (scroll up). The
    // guard must release on the reversal, whatever the gap.
    for (let i = 0; i < 6; i++) await fire(30 + i * 5, "fresh");
  });
  await expect(page.getByTestId("desktop-viewer")).toHaveCount(0, { timeout: 5000 });
  const seen = await page.evaluate(
    () => (window as unknown as { __seen: { phase: string; gone: boolean; prevented: boolean }[] }).__seen,
  );
  expect(seen.filter((e) => e.phase === "tail" && e.prevented).length).toBeGreaterThan(0);
  const fresh = seen.filter((e) => e.phase === "fresh" && e.gone);
  expect(fresh.length).toBeGreaterThan(0);
  expect(fresh.every((e) => !e.prevented)).toBe(true);

  // And a real wheel scroll within 300 ms of the close scrolls the grid.
  await page.mouse.move(600, 400);
  const before = await scrollTop();
  await page.mouse.wheel(0, 300);
  await expect.poll(scrollTop).toBeGreaterThan(before + 50);
  await page.screenshot({ path: `${SHOTS}/fix605f-grid-scrolled-after-close.png` });
});
