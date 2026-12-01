import { type Page, expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";

// #538: the top blur / scrim sits UNDER header text and buttons. Scrolled
// content under the header, iPhone viewport. Screenshots: e2e/screenshots/538-*.png.
const USER = { username: "demo-user", password: "demo-user-pass-1" };

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "iphone", "iPhone viewport only");
});

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator(".tab-bar")).toBeVisible({ timeout: 20000 });
}

// Header text and controls must not sit inside a backdrop-filter element, and no
// positioned layer with a filter may be painted after (above) them. elementsFromPoint
// skips pointer-events:none layers, so this walks the DOM and computed styles instead.
async function expectOnTop(page: Page, sel: string) {
  const problems = await page.locator(sel).first().evaluate((el) => {
    const out: string[] = [];
    const filtered = (n: Element) => {
      const cs = getComputedStyle(n);
      return (cs.backdropFilter || cs.getPropertyValue("-webkit-backdrop-filter") || "none") !== "none";
    };
    for (let n: Element | null = el.parentElement; n && n !== document.body; n = n.parentElement) {
      if (filtered(n)) out.push(`ancestor with backdrop-filter: ${n.className}`);
    }
    const r = el.getBoundingClientRect();
    for (const n of document.querySelectorAll("*")) {
      if (n === el || n.contains(el) || el.contains(n) || !filtered(n)) continue;
      const nr = n.getBoundingClientRect();
      const overlaps = nr.left < r.right && nr.right > r.left && nr.top < r.bottom && nr.bottom > r.top;
      // DOCUMENT_POSITION_FOLLOWING (4): n comes after el, so it paints above at equal z-index.
      if (overlaps && el.compareDocumentPosition(n) & 4 && getComputedStyle(n).zIndex !== "-1") {
        const cz = Number(getComputedStyle(n).zIndex) || 0;
        if (cz >= 0 && !n.closest(".tab-bar,.mobile-library__view-switch")) out.push(`later blur layer over it: ${n.className}`);
      }
    }
    return out;
  });
  expect(problems, `${sel} is covered or blurred`).toEqual([]);
}

test("#538 Library header is sharp over scrolled photos", async ({ page }) => {
  mkdirSync("e2e/screenshots", { recursive: true });
  await signIn(page);
  await page.locator(".tab-bar").getByRole("button", { name: "Library" }).click();
  await page.getByRole("tab", { name: "All Photos" }).click();
  const scroller = page.locator(".mobile-library__scroll:visible").first();
  await expect(async () => {
    await scroller.evaluate((el) => (el.scrollTop = Math.max(0, el.scrollHeight / 2)));
    await page.waitForTimeout(300);
    expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  }).toPass({ timeout: 10000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: "e2e/screenshots/538-library-all.png" });
  for (const sel of [".mobile-library__large-title", ".mobile-library__subtitle", ".mobile-library__select-button"]) {
    if (await page.locator(`${sel}:visible`).count()) await expectOnTop(page, `${sel}:visible`);
  }
});

test("#538 viewer header is sharp over the photo", async ({ page }) => {
  mkdirSync("e2e/screenshots", { recursive: true });
  await signIn(page);
  await page.locator(".tab-bar").getByRole("button", { name: "Library" }).click();
  await page.getByRole("tab", { name: "All Photos" }).click();
  await page.locator(".mobile-library__scroll:visible img").first().click();
  await expect(page.locator(".mobile-viewer__topbar")).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: "e2e/screenshots/538-viewer.png" });
  for (const sel of [".mobile-viewer__title-primary", ".mobile-viewer__topbar .mobile-viewer__icon-button"]) {
    if (await page.locator(sel).count()) await expectOnTop(page, sel);
  }
});
