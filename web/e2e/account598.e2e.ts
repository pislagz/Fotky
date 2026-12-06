import { mkdirSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";

// #598: with a photo open, the sidebar account button opens the account menu
// above the viewer; Esc / outside click close only the menu. Desktop 1440x900.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOT_DIR ?? "/home/rakazo/bots/cmw8ixbcpsvpwpemldnhqrcf4";

test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "desktop sidebar only");
});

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
}

const onTop = (page: Page, name: string) =>
  page.getByRole("menuitem", { name, exact: true }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (hit === el || el.contains(hit));
  });

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme });

    test("account menu opens over the open photo", async ({ page }) => {
      await openViewer(page);
      const menu = page.getByRole("menu", { name: "Account" });
      const trigger = page.getByRole("button", { name: "Account menu" });

      await trigger.click();
      await expect(menu).toBeVisible();
      expect(await onTop(page, "Log Out")).toBe(true);
      expect(await onTop(page, "Passkeys…")).toBe(true);
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/fix598-${scheme}.png` });

      // Esc closes only the menu.
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(page.getByTestId("desktop-viewer")).toBeVisible();

      // Click outside closes the menu; the viewer stays.
      await trigger.click();
      await expect(menu).toBeVisible();
      await page.getByTestId("viewer-title").click();
      await expect(menu).toHaveCount(0);
      await expect(page.getByTestId("desktop-viewer")).toBeVisible();

      // An item is clickable and the viewer stays open behind its dialog.
      await trigger.click();
      await page.getByRole("menuitem", { name: "Passkeys…" }).click();
      await expect(menu).toHaveCount(0);
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(page.getByTestId("desktop-viewer")).toBeVisible();
    });
  });
}
