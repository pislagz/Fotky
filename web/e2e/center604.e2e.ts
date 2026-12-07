import { mkdirSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";

// #604: the Years / Months / All Photos control is centred in the toolbar's own
// box (right of the sidebar), whatever sits to its left and right.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/fix604";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.locator("aside.sidebar").getByRole("button", { name: "Library" }).click();
}

const rects = (page: Page) =>
  page.evaluate(() => {
    const r = (el: Element | null) => (el ? el.getBoundingClientRect() : null);
    const toolbar = r(document.querySelector('[data-testid="shell-toolbar"]'))!;
    const seg = r(document.querySelector(".segmented-control"))!;
    const others = [
      ...document.querySelectorAll(
        '[data-testid="shell-toolbar"] .toolbar-button, [data-testid="shell-toolbar"] input, .shell__search, .desktop-library__zoom-slider',
      ),
    ]
      .map((e) => e.getBoundingClientRect())
      .filter((b) => b.width > 0 && b.height > 0);
    return {
      toolbar: { l: toolbar.left, r: toolbar.right },
      seg: { l: seg.left, r: seg.right },
      others: others.map((b) => ({ l: b.left, r: b.right })),
    };
  });

async function expectCentred(page: Page) {
  await expect
    .poll(async () => {
      const m = await rects(page);
      return Math.abs((m.seg.l + m.seg.r) / 2 - (m.toolbar.l + m.toolbar.r) / 2);
    }, { timeout: 5000 })
    .toBeLessThanOrEqual(1);
  const m = await rects(page);
  for (const o of m.others) {
    // Only neighbours outside the control itself: no horizontal overlap.
    const overlaps = o.l < m.seg.r - 0.5 && o.r > m.seg.l + 0.5;
    const inside = o.l >= m.seg.l - 0.5 && o.r <= m.seg.r + 0.5;
    expect(overlaps && !inside, JSON.stringify({ o, seg: m.seg })).toBeFalsy();
  }
}

for (const size of [
  { width: 1440, height: 900 },
  { width: 1100, height: 800 },
  { width: 1000, height: 800 }, // sidebar open, the tightest width before it auto-hides
]) {
  test(`#604 centred at ${size.width}x${size.height}`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "desktop only");
    mkdirSync(SHOTS, { recursive: true });
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page);
    const toggle = page.locator(".sidebar-toggle");
    const open = async () => (await toggle.getAttribute("aria-expanded")) === "true";
    const setSidebar = async (want: boolean) => {
      if ((await open()) !== want) await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", String(want));
    };
    for (const tab of ["Years", "Months", "All Photos"]) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      await expect(page.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
      for (const want of [true, false]) {
                await setSidebar(want);
        await expectCentred(page);
      }
    }
    // Screenshots
    await page.getByRole("tab", { name: "All Photos", exact: true }).click();
    if (size.width === 1440) {
      await setSidebar(true);
      await expectCentred(page);
      await page.screenshot({ path: `${SHOTS}/fix604-sidebar-open-light.png` });
      await page.emulateMedia({ colorScheme: "dark" });
      await setSidebar(false);
      await expectCentred(page);
      await page.screenshot({ path: `${SHOTS}/fix604-sidebar-collapsed-dark.png` });
    } else if (size.width === 1100) {
      await setSidebar(true);
      await expectCentred(page);
      await page.screenshot({ path: `${SHOTS}/fix604-narrow.png` });
    } else {
      await setSidebar(true);
      await expectCentred(page);
    }
  });
}
