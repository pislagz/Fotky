import { expect, test, type Page } from "@playwright/test";

// #550: the Library tab returns where the user was (or to the newest on a re-tap), and glides.
const USER = { username: "demo-user", password: "demo-user-pass-1" };

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("[data-asset-id]").first()).toBeVisible();
}

test("iPhone: Library tab returns to the last place, re-tap glides to newest (#550)", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone", "iPhone layout");
  const shot = (name: string) => page.screenshot({ path: `e2e/screenshots/550-${name}.png` });
  await signIn(page);
  const scroller = page.locator('[data-testid="library-scroll"]');
  const atEnd = () => scroller.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
  await expect.poll(atEnd).toBeLessThan(2);
  await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
  await page.waitForTimeout(300);
  await page.waitForTimeout(1500);
  // Older pages may load above meanwhile, so compare what is on screen, not pixels.
  const probe = () =>
    scroller.evaluate((el) => {
      const top = el.getBoundingClientRect().top;
      const cells = [...el.querySelectorAll("[data-asset-id]")].filter((c) => c.getBoundingClientRect().top >= top + 120);
      // The cell with the smallest top (leftmost on ties) is the first one on screen.
      cells.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      const cell = cells[0];
      return { id: cell.getAttribute("data-asset-id"), y: Math.round(cell.getBoundingClientRect().top) };
    });
  const placed = await probe();
  await shot("iphone-before-leaving");

  const bar = page.getByRole("navigation", { name: "Primary" });
  await bar.getByRole("button", { name: "More" }).click();
  await bar.getByRole("button", { name: "Library" }).click();
  await page.waitForTimeout(300);
  const back = await probe();
  expect(back.id).toBe(placed.id);
  expect(Math.abs(back.y - placed.y)).toBeLessThan(3);
  await shot("iphone-returned-same-place");

  await bar.getByRole("button", { name: "Library" }).click();
  await page.waitForTimeout(80);
  await shot("iphone-gliding");
  await expect.poll(atEnd).toBeLessThan(2);
  await shot("iphone-newest");

  await bar.getByRole("button", { name: "More" }).click();
  await bar.getByRole("button", { name: "Library" }).click();
  await page.waitForTimeout(300);
  expect(await atEnd()).toBeLessThan(2); // not the position from before the jump
});

test("desktop: End key glides to the newest photos (#550)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop layout");
  await signIn(page);
  const scroller = page.locator('[data-testid="desktop-library-grid"]');
  const atEnd = () => scroller.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
  await expect.poll(atEnd).toBeLessThan(2);
  await scroller.evaluate((el) => { el.scrollTop = 0; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "e2e/screenshots/550-desktop-top.png" });
  await page.keyboard.press("End");
  await page.waitForTimeout(80);
  await page.screenshot({ path: "e2e/screenshots/550-desktop-gliding.png" });
  await expect.poll(atEnd).toBeLessThan(2);
  await page.screenshot({ path: "e2e/screenshots/550-desktop-newest.png" });
});
