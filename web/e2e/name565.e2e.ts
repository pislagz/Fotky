import { expect, test } from "@playwright/test";

// #565 the app's own name is "Fotky" (tab title, PWA manifest).
test("#565 document title and PWA manifest say Fotky", async ({ page, request }, info) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Fotky");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.name).toBe("Fotky");
  expect(manifest.short_name).toBe("Fotky");
  await page.screenshot({ path: `e2e/screenshots/565-title-${info.project.name}.png` });
});
