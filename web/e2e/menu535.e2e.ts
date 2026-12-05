import { expect, test, type Page } from "@playwright/test";

// #535: "Download Unmodified Original" only for edited items. The demo library
// has no edited photo, so the "edited" case patches the one JSON field the
// server computes (`has_edited`, covered by the server tests).
const USER = { username: "demo-user", password: "demo-user-pass-1" };

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "Mac layout");
});

async function open(page: Page, edited: boolean) {
  if (edited) {
    await page.route(/\/api\/libraries\/\d+\/assets\/[^/?]+$/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), has_edited: true } });
    });
    await page.route(/\/selection-summary$/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), edited: 1 } });
    });
  }
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.locator("aside.sidebar").getByRole("button", { name: "Library" }).click();
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
}

for (const edited of [false, true]) {
  const name = edited ? "edited" : "unedited";
  test(`right-click menu, ${name}`, async ({ page }) => {
    await open(page, edited);
    await page.locator("[data-asset-id]").first().click({ button: "right" });
    const menu = page.getByTestId("context-menu");
    await expect(menu.getByRole("menuitem", { name: "Download", exact: true })).toBeVisible();
    await page.waitForTimeout(800);
    await expect(menu.getByRole("menuitem", { name: "Download Unmodified Original" })).toHaveCount(edited ? 1 : 0);
    await page.screenshot({ path: `e2e/screenshots/535-context-${name}.png` });
  });

  test(`viewer Download menu, ${name}`, async ({ page }) => {
    await open(page, edited);
    await page.locator("[data-asset-id]").first().dblclick();
    const bar = page.locator(".desktop-viewer__topbar-right").getByTestId("download-menu");
    await expect(bar).toBeVisible();
    await page.waitForTimeout(800);
    const chevron = bar.getByRole("button", { name: "More Download Options" });
    // Chrome also offers Export to Folder…, so the ▾ exists either way.
    await chevron.click();
    await expect(page.getByRole("menuitem", { name: "Download Unmodified Original" })).toHaveCount(edited ? 1 : 0);
    await page.screenshot({ path: `e2e/screenshots/535-viewer-${name}.png` });
  });
}
