import { mkdirSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";

// #559: desktop sidebar account pill has equal space above (from the footer
// hairline, or the footer top when there is none) and below (to the sidebar's
// bottom edge). Desktop 1440x900 only.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOT_DIR ?? "../../shots-2026-11-13";
const TAG = process.env.SHOT_TAG ?? "after";

test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "sidebar account row is desktop only");
});

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
}

async function gaps(page: Page, sep: boolean) {
  return page.locator("aside.sidebar").evaluate((aside, withSep) => {
    aside.classList.toggle("sidebar--footer-sep", withSep);
    const footer = aside.querySelector(".account-menu")!.getBoundingClientRect();
    const pill = aside.querySelector(".account-menu__row-trigger")!.getBoundingClientRect();
    const side = aside.getBoundingClientRect();
    const hair = withSep ? parseFloat(getComputedStyle(aside.querySelector(".account-menu")!).borderTopWidth) : 0;
    return { top: pill.top - (footer.top + hair), bottom: side.bottom - pill.bottom };
  }, sep);
}

for (const sep of [false, true]) {
  test(`account pill centred in footer (${sep ? "with" : "without"} hairline)`, async ({ page }) => {
    await signIn(page);
    const g = await gaps(page, sep);
    mkdirSync(SHOTS, { recursive: true });
    const side = (await page.locator("aside.sidebar").boundingBox())!;
    await page.screenshot({
      path: `${SHOTS}/acct559-${TAG}-${sep ? "sep" : "nosep"}.png`,
      clip: { x: 0, y: side.y + side.height - 140, width: side.width + 40, height: 140 },
    });
    expect(Math.abs(g.top - g.bottom), JSON.stringify(g)).toBeLessThanOrEqual(1);
  });
}
