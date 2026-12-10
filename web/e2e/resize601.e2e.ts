import { expect, test, type Page } from "@playwright/test";

// #601 follow-up: no desktop "Library" band flash, and the
// same photos staying in view when the grid's width changes.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/fix608e";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("[data-asset-id]").first()).toBeVisible();
}

// Ids of tiles inside the scroller's viewport, top to bottom.
const visibleIds = (page: Page) =>
  page.locator('[data-testid="desktop-library-grid"]').evaluate((el) => {
    const box = el.getBoundingClientRect();
    return [...el.querySelectorAll<HTMLElement>("[data-asset-id]")]
      .filter((c) => {
        const r = c.getBoundingClientRect();
        return r.top >= box.top && r.bottom <= box.bottom;
      })
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left)
      .map((c) => c.dataset.assetId!);
  });

const settle = (page: Page) => page.waitForTimeout(700);

test("desktop: the mobile-style Library band never renders, however the grid is scrolled or resized (#601)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop only");
  await signIn(page);
  await expect(page.getByRole("tab", { name: "All Photos", exact: true })).toBeVisible();
  const scroller = page.locator('[data-testid="desktop-library-grid"]');
  // Watch every DOM change (and every frame): a band in the flow (not the
  // clipped screen-reader heading) or a phone header must never exist.
  await page.evaluate(() => {
    const w = window as unknown as { __bad: string[] };
    w.__bad = [];
    const check = () => {
      const heading = document.querySelector<HTMLElement>('[data-testid="page-heading"]');
      if (heading && !heading.hasAttribute("data-overlay")) w.__bad.push("page-heading in flow");
      if (document.querySelector(".large-title-bar, .mobile-library, .shell--mobile")) w.__bad.push("mobile chrome");
    };
    new MutationObserver(check).observe(document.body, { subtree: true, childList: true, attributes: true });
    const frame = () => {
      check();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  // Fast scrollbar drags over placeholder rows.
  for (const f of [0.1, 0.9, 0.3, 0.7, 0.5, 0.05, 1]) {
    await scroller.evaluate((el, fraction) => {
      el.scrollTop = (el.scrollHeight - el.clientHeight) * fraction;
    }, f);
    // Long enough for the jump (150ms debounce) to reload the window around
    // the new position, short enough to catch the frames while it loads.
    await page.waitForTimeout(260);
  }
  // Sidebar collapse and expand, sampled while it animates.
  for (const name of ["Hide sidebar", "Show sidebar", "Hide sidebar", "Show sidebar"]) {
    await page.getByRole("button", { name }).click();
    await page.waitForTimeout(120);
  }
  await settle(page);
  expect(await page.evaluate(() => (window as unknown as { __bad: string[] }).__bad)).toEqual([]);
});

test("desktop: the same photos stay in view through sidebar collapse, expand and window resize (#601)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop only");
  await signIn(page);
  await expect(page.getByRole("tab", { name: "All Photos", exact: true })).toBeVisible();
  const scroller = page.locator('[data-testid="desktop-library-grid"]');
  await scroller.evaluate((el) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  });
  await expect.poll(async () => (await visibleIds(page)).length, { timeout: 10000 }).toBeGreaterThan(5);
  await settle(page);
  // The photo at the top, plus its distance from the top edge.
  const probe = async () => {
    const ids = await visibleIds(page);
    return { ids, first: ids[0] };
  };
  const topOf = (id: string) =>
    page.evaluate((assetId) => {
      const grid = document.querySelector('[data-testid="desktop-library-grid"]')!.getBoundingClientRect();
      return document.querySelector(`[data-asset-id="${assetId}"]`)!.getBoundingClientRect().top - grid.top;
    }, id);
  // Thumbnails decoded, so the shots show photos and not grey tiles.
  const decoded = () => scroller.evaluate((el) => [...el.querySelectorAll<HTMLImageElement>("img")].filter((i) => i.complete && i.naturalWidth > 0).length);
  await expect.poll(decoded, { timeout: 25000 }).toBeGreaterThan(20);
  const before = await probe();
  const offset = await topOf(before.first);
  await page.screenshot({ path: `${SHOTS}/fix608b-mac-before-collapse.png` });

  const stillThere = async (label: string) => {
    await settle(page);
    const now = await visibleIds(page);
    expect(now, label).toContain(before.first);
    // Not just somewhere: within a row or two of where it was.
    expect(Math.abs((await topOf(before.first)) - offset), label).toBeLessThan(160);
  };

  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await stillThere("sidebar collapsed");
  await expect.poll(decoded, { timeout: 25000 }).toBeGreaterThan(20);
  await page.screenshot({ path: `${SHOTS}/fix608b-mac-after-collapse.png` });
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await stillThere("sidebar expanded");
  await page.setViewportSize({ width: 1100, height: 900 });
  await stillThere("window 1440 -> 1100");
  await page.setViewportSize({ width: 1440, height: 900 });
  await stillThere("window back to 1440");
  // The scrollbar still covers the whole library.
  const [height, client] = await scroller.evaluate((el) => [el.scrollHeight, el.clientHeight]);
  expect(height).toBeGreaterThan(client * 10);
});

test("iPhone: the grid scrolls in the native scroller, with no custom scrubber or hidden scrollbar (#601)", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone", "iPhone only");
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page);
  const scroller = page.locator('[data-testid="library-scroll"]');
  // iOS draws its own indicator (long-press to drag); nothing fakes one.
  await expect(page.getByTestId("scrubber-handle")).toHaveCount(0);
  await expect(page.getByTestId("scrubber-track")).toHaveCount(0);
  await expect(page.locator(".scrubber")).toHaveCount(0);
  const css = await scroller.evaluate((el) => {
    const own = getComputedStyle(el);
    const bar = getComputedStyle(el, "::-webkit-scrollbar");
    const rootBar = getComputedStyle(document.documentElement, "::-webkit-scrollbar");
    return {
      overflowY: own.overflowY,
      scrollbarWidth: own.scrollbarWidth,
      barDisplay: bar.display,
      rootBarDisplay: rootBar.display,
      touchAction: own.touchAction,
    };
  });
  expect(css.overflowY).toBe("auto");
  expect(css.scrollbarWidth).not.toBe("none");
  expect(css.barDisplay).not.toBe("none");
  expect(css.rootBarDisplay).not.toBe("none");
  expect(css.touchAction).toBe("pan-y");

  // scrollHeight is the true full library height (exact check: scroll601.e2e.ts).
  const [height, client] = await scroller.evaluate((el) => [el.scrollHeight, el.clientHeight]);
  expect(height).toBeGreaterThan(client * 10);

  // Jumping to the middle lands on loaded photos.
  await scroller.evaluate((el) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  });
  await expect.poll(() => scroller.locator("[data-asset-id]").count(), { timeout: 8000 }).toBeGreaterThan(3);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/fix608c-iphone-library-midscroll.png` });
});

test("desktop: Library screenshot, unchanged by the phone scroller work (#601)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop only");
  await signIn(page);
  await expect(page.getByRole("tab", { name: "All Photos", exact: true })).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/fix608c-mac-library.png` });
});

test("desktop: a bottom strip as tall as the scrollbar is wide ends the track clear of the resize edge; phone is unchanged (#601)", async ({ page }, info) => {
  await signIn(page);
  test.skip(!["desktop", "iphone"].includes(info.project.name), "desktop and iphone only");
  const phone = info.project.name === "iphone";
  const scroller = page.locator(phone ? '[data-testid="library-scroll"]' : '[data-testid="desktop-library-grid"]');
  if (!phone) await expect(page.getByRole("tab", { name: "All Photos", exact: true })).toBeVisible();
  await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect.poll(() => scroller.locator("[data-asset-id]").count(), { timeout: 8000 }).toBeGreaterThan(3);
  const decoded = () => scroller.evaluate((el) => [...el.querySelectorAll<HTMLImageElement>("img")].filter((i) => i.complete && i.naturalWidth > 0).length);
  await expect.poll(decoded, { timeout: 25000 }).toBeGreaterThan(3);
  await page.waitForTimeout(700);
  const gap = await scroller.evaluate((el) => window.innerHeight - el.getBoundingClientRect().bottom);
  if (phone) expect(gap).toBe(0);
  else {
    const bar = await scroller.evaluate((el) => el.offsetWidth - el.clientWidth);
    const expected = bar > 0 ? bar : 15;
    expect(gap).toBe(expected);
    const strip = await page.getByTestId("desktop-library-track-strip").boundingBox();
    expect(strip!.height).toBe(expected);
    const box = await scroller.boundingBox();
    expect(Math.round(box!.y + box!.height)).toBe(Math.round(strip!.y));
  }
  await page.screenshot({ path: `${SHOTS}/fix608e-${phone ? "iphone-library" : "mac-library-end"}.png` });
});
