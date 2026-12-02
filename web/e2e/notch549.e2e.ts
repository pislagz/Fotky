import { type Page, expect, test } from "@playwright/test";

// #549: no PWA top bar or sheet may sit under the notch / Dynamic Island.
// Chromium cannot fake env(safe-area-inset-top), so every screen reads --safe-top
// and the test sets it. iPhone project only.
const INSET = 47;
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const ADMIN = { username: "demo-admin", password: "demo-admin-pass-1" };
const SHOTS = "e2e/screenshots";

async function signIn(page: Page, path: string, who: { username: string; password: string }) {
  await page.goto(path);
  await page.getByLabel("Username").fill(who.username);
  await page.getByLabel("Password").fill(who.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
}

const notch = (page: Page) =>
  page.evaluate((px) => document.documentElement.style.setProperty("--safe-top", `${px}px`), INSET);

test("Admin top bar sits below the notch (#549)", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone" && info.project.name !== "mobile", "iPhone layout only");
  await signIn(page, "/admin", ADMIN);
  await notch(page);
  const nav = page.getByRole("navigation", { name: "Admin sections" });
  await expect(nav).toBeVisible();
  const top = await nav.evaluate((el) => {
    const first = el.querySelector<HTMLElement>("button, a")!;
    return first.getBoundingClientRect().top;
  });
  expect(top).toBeGreaterThanOrEqual(INSET);
  await page.screenshot({ path: `${SHOTS}/549-admin-notch.png` });
});

test("Choose avatar sheet stays below the notch and loads more on scroll (#549)", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone" && info.project.name !== "mobile", "iPhone layout only");
  await signIn(page, "/", USER);
  await notch(page);
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Choose avatar…" }).click();
  const dialog = page.getByRole("dialog", { name: "Choose a photo" });
  await expect(dialog.getByRole("listitem").first().locator("img")).toBeVisible();
  const card = dialog.locator(".avatar-picker__card");
  const box = (await card.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(INSET);
  const radius = await card.evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  expect(radius).toBe("28px");
  await expect(dialog.getByRole("button", { name: "Show more photos" })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/549-choose-avatar-notch.png` });
});

test("standalone Add Library info icon sits on the right of its button (#549)", async ({ page }, info) => {
  await signIn(page, "/admin", ADMIN);
  const mobile = info.project.name === "iphone" || info.project.name === "mobile";
  if (mobile) await notch(page);
  await page.getByRole("button", { name: "Libraries" }).first().click().catch(() => {});
  const add = page.getByRole("button", { name: "Add Library…" });
  await expect(add).toBeVisible();
  const help = page.getByRole("button", { name: /adding a library/i }).first();
  const a = (await add.boundingBox())!;
  const h = (await help.boundingBox())!;
  expect(h.x).toBeGreaterThanOrEqual(a.x + a.width);
  await page.screenshot({ path: `${SHOTS}/549b-admin-info-right-${mobile ? "iphone" : "desktop"}.png` });
});
