import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

const USER = { username: "demo-user", password: "demo-user-pass-1" };

// #536: a truncated sidebar name has exactly one tooltip (ours), no native one.
// Screenshots: e2e/screenshots/536-*.png.
test("one tooltip on a long sidebar name (#536)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop layout only");
  mkdirSync("e2e/screenshots", { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("[data-asset-id]").first()).toBeVisible();
  const labels = page.locator("#app-sidebar .sidebar__label");
  await expect(labels.first()).toBeVisible();
  await page.locator(".shell").evaluate((el) => (el as HTMLElement).style.setProperty("--sidebar-width", "170px"));
  const cut = await labels.evaluateAll((els) => els.map((el) => el.scrollWidth > el.clientWidth));
  const target = cut.indexOf(true);
  expect(target).toBeGreaterThanOrEqual(0);
  const label = page.locator("#app-sidebar .sidebar__label-hit").nth(target);
  const full = (await label.textContent()) ?? "";
  await label.hover();
  await expect(page.locator(".sidebar-tooltip")).toHaveCount(1, { timeout: 3000 });
  await page.waitForTimeout(1200);
  await expect(page.locator(".sidebar-tooltip")).toHaveCount(1);
  await expect(page.locator(".sidebar-tooltip")).toHaveText(full);
  // No native tooltip source on the hovered element, any ancestor, or in the sidebar.
  const native = await label.evaluate((el) => {
    const found: string[] = [];
    for (let n: Element | null = el; n; n = n.parentElement) {
      if (n.hasAttribute("title") || n.hasAttribute("xlink:title")) found.push(n.tagName);
    }
    document.querySelectorAll("#app-sidebar svg title, #app-sidebar [title]").forEach((t) => found.push(t.tagName));
    return found;
  });
  expect(native).toEqual([]);
  await page.screenshot({ path: "e2e/screenshots/536-hover-tooltip.png", clip: { x: 0, y: 0, width: 520, height: 900 } });
  await page.screenshot({ path: "e2e/screenshots/536-hover-full.png" });
});
