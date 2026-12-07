import { type APIRequestContext, expect, test } from "@playwright/test";

// #555 optional display name. Screenshots go to SHOTS_DIR (gitignored).
const ADMIN = { username: "demo-admin", password: "demo-admin-pass-1" };
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots";
const FAMILY = { enabled: true, passwordless_signin: "private" };

async function adminApi(api: APIRequestContext) {
  expect((await api.post("/api/auth/login", { data: ADMIN })).ok()).toBeTruthy();
  return api;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ playwright, baseURL }) => {
  const api = await adminApi(await playwright.request.newContext({ baseURL }));
  expect((await api.patch(`/api/admin/users/${USER.username}`, { data: { display_name: "Alex Demo" } })).ok()).toBeTruthy();
  await api.put("/api/admin/settings/family-login", { data: FAMILY });
  await api.dispose();
});

test.afterAll(async ({ playwright, baseURL }) => {
  const api = await adminApi(await playwright.request.newContext({ baseURL }));
  await api.patch(`/api/admin/users/${USER.username}`, { data: { display_name: "" } });
  await api.put("/api/admin/settings/family-login", { data: { ...FAMILY, enabled: false } });
  await api.dispose();
});

test("Who’s watching shows the display name, else the username", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Who’s watching?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Alex Demo" })).toBeVisible();
  await expect(page.getByRole("button", { name: USER.username })).toHaveCount(0);
  await expect(page.getByRole("button", { name: ADMIN.username })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/555-who-is-watching-${info.project.name}.png` });
});

test("Settings: the user edits their own display name", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Alex Demo" }).click();
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Password")).toHaveCount(0);
  if (info.project.name === "desktop") {
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Display Name…" }).click();
  } else {
    await page.locator(".tab-bar button", { hasText: "More" }).click();
    await page.getByRole("button", { name: "Display name…" }).click();
  }
  const field = page.getByRole("textbox", { name: "Display name" });
  await expect(field).toHaveValue("Alex Demo");
  await page.screenshot({ path: `${SHOTS}/555-settings-display-name-${info.project.name}.png` });
  await field.fill("Alex D.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const me = await (await page.request.get("/api/me")).json();
  expect(me.display_name).toBe("Alex D.");
  expect(me.username).toBe(USER.username);
  await page.request.put("/api/me/display-name", { data: { display_name: "Alex Demo" } });
});

test("Admin > People: display name field", async ({ page }, info) => {
  test.skip(info.project.name === "small", "iphone + desktop only");
  await page.goto("/admin#people");
  await page.getByLabel("Username").fill(ADMIN.username);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Alex Demo").first().click();
  await expect(page.getByText("Display name").first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/555-admin-user-${info.project.name}.png` });
  await page.getByRole("button", { name: /Display name/ }).first().click();
  await expect(page.getByRole("textbox", { name: "Display name" })).toHaveValue("Alex Demo");
  await page.screenshot({ path: `${SHOTS}/555-admin-display-name-sheet-${info.project.name}.png` });
});
