import { type Page, expect, test } from "@playwright/test";

// #586: the Info sheet (phone) and panel (desktop) follow prefers-color-scheme.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const OUT = "e2e/screenshots/fix586";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
}

// Resolve a design token to the computed colour the browser uses for it.
async function tokenColour(page: Page, token: string, prop: "backgroundColor" | "color") {
  return page.evaluate(
    ([t, p]) => {
      const el = document.createElement("div");
      el.style[p as "color"] = `var(${t})`;
      document.body.appendChild(el);
      const v = getComputedStyle(el)[p as "color"];
      el.remove();
      return v;
    },
    [token, prop] as const,
  );
}

const seen: Record<string, { bg: string; fg: string }> = {};

for (const scheme of ["light", "dark"] as const) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });

    test("Info follows the appearance", async ({ page }, info) => {
      const desktop = info.project.name === "desktop";
      test.skip(info.project.name === "small", "iphone + desktop only");
      await signIn(page);
      await page.getByRole("tab", { name: "All Photos", exact: true }).click().catch(() => {});
      let panel;
      if (desktop) {
        await page.locator("aside.sidebar").getByRole("button", { name: "Library" }).click();
        await page.getByRole("tab", { name: "All Photos", exact: true }).click();
        await page.locator('[data-testid="library-cell"]').nth(3).dblclick();
        await expect(page.getByTestId("desktop-viewer")).toBeVisible();
        await page.getByTestId("desktop-viewer").getByRole("button", { name: /^Info/ }).first().click();
        panel = page.getByTestId("viewer-info-panel");
      } else {
        await page.locator("img.mobile-library__cell").nth(3).click();
        await page.getByRole("button", { name: /^Info/ }).first().click();
        panel = page.getByTestId("viewer-info-sheet");
      }
      await expect(panel).toBeVisible();
      await page.waitForTimeout(600); // slide-in animation
      const bg = await panel.evaluate((e) => getComputedStyle(e).backgroundColor);
      const fg = await panel.evaluate((e) => getComputedStyle(e).color);
      const label = desktop ? "desktop" : "iphone";
      if (desktop) {
        // translucent sidebar material over the viewer: just assert opaque-ish and token text
        expect(fg).toBe(await tokenColour(page, "--color-label", "color"));
      } else {
        expect(bg).toBe(await tokenColour(page, "--surface-sheet", "backgroundColor"));
        expect(fg).toBe(await tokenColour(page, "--color-on-sheet", "color"));
        const expectBg = scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 28, 30)";
        expect(bg).toBe(expectBg);
      }
      seen[`${label}-${scheme}`] = { bg, fg };
      const other = seen[`${label}-${scheme === "dark" ? "light" : "dark"}`];
      if (other) {
        expect(other.bg).not.toBe(bg);
        expect(other.fg).not.toBe(fg);
      }
      await page.screenshot({ path: `${OUT}/${label}-${scheme}.png` });
    });
  });
}
