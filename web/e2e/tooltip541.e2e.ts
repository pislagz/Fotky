import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

const USER = { username: "demo-user", password: "demo-user-pass-1" };

// #536/#541: folder row + child album row, both long. At any moment at most one
// tooltip node exists and it is visible; moving between rows replaces it.
test("never two sidebar tooltips (#541)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop layout only");
  mkdirSync("e2e-shots-541", { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("[data-asset-id]").first()).toBeVisible();
  await page.locator(".shell").evaluate((el) => (el as HTMLElement).style.setProperty("--sidebar-width", "170px"));
  const labels = page.locator("#app-sidebar .sidebar__label");
  await expect(labels.first()).toBeVisible();
  const cut = await labels.evaluateAll((els) =>
    els.map((el, i) => (el.scrollWidth > el.clientWidth ? { i, text: el.textContent, folder: !!el.closest("summary") } : null)).filter(Boolean),
  );
  const folder = cut.find((c) => c!.folder)!;
  const child = cut.find((c) => !c!.folder && c!.text === folder.text) ?? cut.find((c) => !c!.folder)!;
  expect(folder && child).toBeTruthy();
  const one = async (text: string) => {
    await page.waitForTimeout(1300);
    const tips = page.locator(".sidebar-tooltip, [role=tooltip]");
    await expect(tips).toHaveCount(1);
    await expect(tips).toBeVisible();
    await expect(tips).toHaveText(text);
    expect(await page.evaluate(() => document.querySelectorAll("#app-sidebar [title], #app-sidebar title").length)).toBe(0);
    // WebKit's own "text is cut off" tooltip needs text-overflow: ellipsis on the
    // element under the pointer or an ancestor; none may be there.
    const hit = await page.evaluate(() => {
      const row = document.querySelector(".sidebar__label-hit:hover") as HTMLElement;
      const r = row.getBoundingClientRect();
      const found: string[] = [];
      for (let n = document.elementFromPoint(r.left + 4, r.top + r.height / 2); n; n = n.parentElement) {
        if (getComputedStyle(n).textOverflow === "ellipsis") found.push(n.className);
      }
      return found;
    });
    expect(hit).toEqual([]);
  };
  const hits = page.locator("#app-sidebar .sidebar__label-hit");
  const f = hits.nth(folder!.i);
  const c = hits.nth(child!.i);
  await c.hover();
  await one(child!.text!);
  await page.screenshot({ path: "e2e-shots-541/child.png", clip: { x: 0, y: 0, width: 520, height: 900 } });
  await f.hover(); // child -> folder
  await one(folder!.text!);
  await c.hover(); // folder -> child
  await one(child!.text!);
  await page.mouse.move(900, 400); // leave the sidebar
  await expect(page.locator(".sidebar-tooltip")).toHaveCount(0);
});
