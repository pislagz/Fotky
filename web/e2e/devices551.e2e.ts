import { type Page, expect, test } from "@playwright/test";

// #551: device names are readable and renamable. Screenshots: web/e2e/screenshots/551-*.png
const ADMIN = { username: "demo-admin", password: "demo-admin-pass-1" };
const SHOTS = "e2e/screenshots";
const NEW_NAME = "Pawel's e2e device";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(ADMIN.username);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
}

for (const scheme of ["light", "dark"] as const) {
  test(`devices dialog and admin list (${scheme})`, async ({ page, isMobile }, info) => {
    test.skip(info.project.name === "small", "iPhone and Mac only");
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const tag = `${SHOTS}/551-${info.project.name}-${scheme}`;
    await signIn(page);
    if (isMobile) {
      await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "More" }).click();
      await page.getByRole("button", { name: "Devices", exact: true }).click();
    } else {
      await page.getByRole("button", { name: "Account menu" }).click();
      await page.getByRole("menuitem", { name: "Devices…" }).click();
    }
    const dialog = page.getByRole("dialog", { name: "Devices" });
    await expect(dialog).toBeVisible();
    // Older demo sessions may predate UA storage; this device must read well.
    const mine = dialog.locator("li", { hasText: "This device" });
    await expect(mine).not.toContainText("Unknown device");
    await expect(mine).toContainText(/ on /);
    await page.screenshot({ path: `${tag}-devices.png` });

    await mine.getByRole("button", { name: /^Rename/ }).click();
    const input = dialog.getByLabel("Device name");
    await input.fill(NEW_NAME);
    await page.screenshot({ path: `${tag}-rename.png` });
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(mine.getByText(NEW_NAME)).toBeVisible();
    await page.screenshot({ path: `${tag}-renamed.png` });
    await dialog.getByRole("button", { name: "Done" }).click();

    await page.goto("/admin");
    await page.getByRole("navigation", { name: "Admin sections" }).getByRole("button", { name: "Devices" }).click();
    await expect(page.getByText(NEW_NAME).first()).toBeVisible();
    await page.screenshot({ path: `${tag}-admin.png`, fullPage: true });
  });
}
