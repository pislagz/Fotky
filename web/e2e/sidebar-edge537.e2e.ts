import { type Page, expect, test } from "@playwright/test";

// #537: the Mac sidebar scroller spans the full sidebar width (scrollbar hugs
// the right edge); the footer stays pinned.
const USER = { username: "demo-user", password: "demo-user-pass-1" };

async function signIn(page: Page) {
  await page.route("**/api/libraries/*/albums", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    for (let i = 0; i < 60; i++) {
      body.tree.push({ id: `X${i}`, kind: "album", title: `Long list album ${i + 1}`, count: 3, cover_id: null, children: [] });
    }
    await route.fulfill({ response: res, json: body });
  });
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
}

test("desktop: sidebar scroller right edge equals the sidebar's, footer pinned", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop only");
  await page.setViewportSize({ width: 1280, height: 600 });
  await signIn(page);
  const aside = page.locator("aside.sidebar");
  const scroller = aside.locator(".sidebar__scroll");
  const footer = aside.locator(".account-menu");
  await expect(aside.getByText("Long list album 60")).toBeAttached();
  await expect.poll(() => scroller.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);

  const edges = async () => {
    const a = (await aside.boundingBox())!;
    const s = (await scroller.boundingBox())!;
    // The aside's 1px right border sits outside its padding box.
    const border = await aside.evaluate((e) => parseFloat(getComputedStyle(e).borderRightWidth));
    return { aside: a.x + a.width - border, scroller: s.x + s.width, left: s.x - a.x };
  };
  const e = await edges();
  expect(Math.abs(e.scroller - e.aside)).toBeLessThanOrEqual(1);
  expect(e.left).toBeLessThanOrEqual(1);

  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
  const f = (await footer.boundingBox())!;
  expect(f.y + f.height).toBeLessThanOrEqual(600.5);
  await expect(footer).toBeInViewport();
  const e2 = await edges();
  expect(Math.abs(e2.scroller - e2.aside)).toBeLessThanOrEqual(1);
  await aside.screenshot({ path: "e2e/screenshots/537-sidebar-scrolled.png" });
  await page.screenshot({ path: "e2e/screenshots/537-window.png" });
});
