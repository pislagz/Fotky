import { type Page, expect, test } from "@playwright/test";

// #547: the Save Image tray and the Copy documents icons, in place.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const OUT = "e2e/screenshots";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
}

test.use({ deviceScaleFactor: 3 });

test("iPhone viewer ••• menu: Copy Photo and Download", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone", "iphone only");
  await signIn(page);
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
  await page.locator("img.mobile-library__cell").nth(0).click();
  await page.waitForTimeout(600);
  await page.getByTestId("mobile-viewer").getByRole("button", { name: "More" }).tap();
  const menu = page.getByRole("menu", { name: "More" });
  await expect(menu).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/547-iphone-viewer-more-menu.png` });
});

test("desktop toolbar Download and right-click menu", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop only");
  await signIn(page);
  await page.locator("aside.sidebar").getByRole("button", { name: "Library" }).click();
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
  const cell = page.locator('[data-testid="library-cell"]');
  await cell.nth(3).click();
  const dl = page.locator('button.toolbar-button[title="Download"]');
  await expect(dl.locator("svg")).toBeVisible();
  await page.screenshot({ path: `${OUT}/547-desktop-toolbar-download.png`, clip: { x: 700, y: 0, width: 740, height: 70 } });
  await cell.nth(3).click({ button: "right" });
  await expect(page.getByTestId("context-menu")).toBeVisible();
  await page.screenshot({ path: `${OUT}/547-desktop-context-menu.png` });
  await page.keyboard.press("Escape");
  await cell.nth(3).dblclick();
  const viewer = page.getByTestId("desktop-viewer");
  await expect(viewer).toBeVisible();
  await page.locator(".desktop-viewer__topbar-right").screenshot({ path: `${OUT}/547-desktop-viewer-toolbar.png` });
});
