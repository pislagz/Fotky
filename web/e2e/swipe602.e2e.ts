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

  // The whole gesture as a Mac sends it: the fingers are still speeding up when
  // the photo closes (100 px), slow down before they lift, then about 1.4 s of
  // momentum that starts faster than they left off. Headless
  // Playwright wheel calls are too slow and uneven to model a trackpad, so the
  // events are synthetic with exact 60 Hz timestamps. Synthetic events never
  // scroll, so what counts is that every single one is cancelled.
  const seen = await page.evaluate(async () => {
    const deltas = [-10, -20, -30, -40, -50, -60, -70, -80, -60, -40, -25, -12];
    for (let d = 82; d >= 1; d *= 0.95) deltas.push(-Math.round(d));
    const out: { i: number; deltaY: number; gone: boolean; prevented: boolean }[] = [];
    let stamp = performance.now();
    for (const [i, deltaY] of deltas.entries()) {
      stamp += 16;
      const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2) ?? document.body;
      const event = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true });
      Object.defineProperty(event, "timeStamp", { value: stamp });
      const gone = !document.querySelector('[data-testid="desktop-viewer"]');
      at.dispatchEvent(event);
      out.push({ i, deltaY, gone, prevented: event.defaultPrevented });
      await new Promise((r) => setTimeout(r, 16));
    }
    return out;
  });
  await expect(page.getByTestId("desktop-viewer")).toHaveCount(0, { timeout: 5000 });
  // Much of the tail reached the grid itself, and none of it got through.
  expect(seen.filter((e) => e.gone).length).toBeGreaterThan(20);
  expect(seen.filter((e) => !e.prevented)).toEqual([]);
  await page.waitForTimeout(300);
  expect(Math.abs((await scrollTop()) - before)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${SHOTS}/fix605c-grid-after-close.png` });

  // A new gesture after the momentum has ended scrolls the grid.
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 300);
  await expect.poll(scrollTop).toBeGreaterThan(before + 50);
});

// #602: a real scroll that starts during the momentum tail, without waiting for
// it to run out, must not be eaten by the guard. `swallowed` is how many events
// it may take to tell the new gesture from the old one.
for (const { name, deltas, swallowed } of [
  { name: "the other way", deltas: [30, 35, 40, 45, 50, 55], swallowed: 0 },
  { name: "the same way", deltas: [-1, -3, -6, -10, -15, -20], swallowed: 2 },
]) {
  test(`a fresh scroll ${name} right after the swipe is not suppressed`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "Mac layout only");
    await openViewer(page);
    const scrollTop = () => page.getByTestId("desktop-library-grid").evaluate((el) => el.scrollTop);
    const seen = await page.evaluate(async (fresh) => {
      const out: { phase: string; gone: boolean; prevented: boolean }[] = [];
      // Real 16 ms timers stall on a loaded machine, so the gesture runs on a
      // virtual clock: the swipe handler and the viewer's unmount read
      // performance.now(), the guard the event's timeStamp.
      const realNow = performance.now.bind(performance);
      let virtual = realNow();
      const fire = async (deltaY: number, phase: string, dt = 16) => {
        virtual += dt;
        const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2) ?? document.body;
        const event = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true });
        Object.defineProperty(event, "timeStamp", { value: virtual });
        const gone = !document.querySelector('[data-testid="desktop-viewer"]');
        at.dispatchEvent(event);
        out.push({ phase, gone, prevented: event.defaultPrevented });
        await new Promise((r) => setTimeout(r, 0));
      };
      performance.now = () => virtual;
      try {
        for (let i = 0; i < 8; i++) await fire(-25, "swipe");
        for (let i = 0, d = -40; i < 6; i++, d *= 0.8) await fire(d, "tail");
        // Wait (bounded) until the close animation has removed the viewer, so the
        // fresh events land on the grid. The virtual clock stands still meanwhile.
        const t0 = realNow();
        while (document.querySelector('[data-testid="desktop-viewer"]') && realNow() - t0 < 5000) {
          await new Promise((r) => requestAnimationFrame(() => r(null)));
        }
        // 60 ms to put the fingers back down: too short to count as a pause.
        for (const [i, deltaY] of fresh.entries()) await fire(deltaY, "fresh", i === 0 ? 60 : 16);
      } finally {
        performance.now = realNow;
      }
      return out;
    }, deltas);
    expect(seen.filter((e) => e.phase === "tail").every((e) => e.prevented)).toBe(true);
    const freshSeen = seen.filter((e) => e.phase === "fresh");
    expect(freshSeen.every((e) => e.gone)).toBe(true);
    expect(freshSeen.map((e) => e.prevented)).toEqual(deltas.map((_, i) => i < swallowed));

    // And a real wheel scroll moves the grid.
    await page.mouse.move(600, 400);
    const before = await scrollTop();
    await page.mouse.wheel(0, 300);
    await expect.poll(scrollTop).toBeGreaterThan(before + 50);
    if (swallowed === 0) await page.screenshot({ path: `${SHOTS}/fix605f-grid-scrolled-after-close.png` });
  });
}

// Zoomed in, the swipe pans; pulling on past the top edge closes like at fit.
test("a zoomed photo closes when pulled past its top edge, without a jump", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Mac layout only");
  await openViewer(page);
  const viewer = page.getByTestId("desktop-viewer");
  const still = viewer.locator(".viewer-still");
  const box = (await page.getByTestId("desktop-viewer-stage").boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(still).toHaveCSS("transform", /matrix\(2\.5, 0, 0, 2\.5/);
  await page.waitForTimeout(400);

  // Runs in the page so the steps stay closer together than the swipe gap.
  const swipe = (deltas: number[]) =>
    page.evaluate(async (list) => {
      const stage = document.querySelector('[data-testid="desktop-viewer-stage"]')!;
      const photo = stage.querySelector(".viewer-still")!;
      const centre = () => {
        const r = photo.getBoundingClientRect();
        return { y: r.top + r.height / 2, h: r.height, closing: !!document.querySelector("[data-zoom-closing]") };
      };
      const seen = [];
      for (const deltaY of list) {
        stage.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
        await new Promise((r) => requestAnimationFrame(r));
        seen.push(centre());
      }
      return seen;
    }, deltas);

  // Short swipes to the top edge: what goes past it springs back.
  const y = () => still.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).f);
  let edge = -1;
  for (let i = 0; i < 40 && (await y()) !== edge; i++) {
    edge = await y();
    await swipe([-10, -10, -10, -10]);
    await page.waitForTimeout(500);
  }
  await expect(viewer).toBeVisible();
  await expect(still).toHaveCSS("transform", /matrix\(2\.5, 0, 0, 2\.5/);

  // One swipe on: resisted, then the photo follows and shrinks, then it closes.
  const seen = await swipe(Array(24).fill(-10));
  const first = seen.findIndex((f) => f.closing);
  expect(first).toBeGreaterThan(10);
  expect(seen[first - 1].h).toBeLessThan(seen[0].h);
  // The close animation picks the photo up where the fingers left it.
  expect(Math.abs(seen[first].y - seen[first - 1].y)).toBeLessThan(80);
  expect(seen[first].h / seen[first - 1].h).toBeGreaterThan(0.8);
  await expect(viewer).toHaveCount(0, { timeout: 5000 });
});
