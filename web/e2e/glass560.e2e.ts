import { type Page, expect, test } from "@playwright/test";

// #560: sidebar title bar = top bar height, liquid glass, hairline when scrolled.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "../../shots-2026-11-13";
const TAG = process.env.SHOTS_TAG ?? "after";

async function signIn(page: Page) {
  await page.route("**/api/libraries/*/albums", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    for (let i = 0; i < 60; i++) {
      body.tree.push({ id: `X${i}`, kind: "album", title: `Long list album ${i + 1}`, count: 3, cover_id: null, children: [] });
    }
    await route.fulfill({ response: res, json: body });
  });
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await expect(page.locator("aside.sidebar").getByText("Long list album 60")).toBeAttached();
}

for (const size of [{ width: 1440, height: 900 }, { width: 1000, height: 800 }]) {
  test(`sidebar title bar aligns and is glass, ${size.width}x${size.height}`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "desktop only");
    await page.setViewportSize(size);
    await signIn(page);
    const aside = page.locator("aside.sidebar");
    const bar = aside.getByTestId("sidebar-titlebar");
    const scroller = aside.locator(".sidebar__scroll");
    const toolbar = page.getByTestId("shell-toolbar");
    await expect(toolbar).toBeVisible();
    const bottom = async (l: typeof bar) => {
      const b = (await l.boundingBox())!;
      return b.y + b.height;
    };
    expect(Math.abs((await bottom(bar)) - (await bottom(toolbar)))).toBeLessThanOrEqual(1);

    // The track starts at the bar's bottom line (inset button) while the
    // scroller itself pads its content below the bar.
    const inset = await scroller.evaluate((e) => ({
      // Pseudo-element scrollbar styles are not queryable via getComputedStyle.
      btn: (() => {
        for (const sheet of Array.from(document.styleSheets))
          for (const r of Array.from(sheet.cssRules))
            if (r instanceof CSSStyleRule && r.selectorText.includes(".sidebar__scroll::-webkit-scrollbar-button")) return r.style.height;
        return "";
      })(),
      pad: parseFloat(getComputedStyle(e).paddingTop),
    }));
    const barH = (await bar.boundingBox())!.height;
    expect(inset.pad).toBeGreaterThanOrEqual(barH);
    expect(inset.btn).toBe("var(--size-toolbar-desktop)");
    const first = (await aside.locator(".sidebar__item").first().boundingBox())!;
    expect(first.y).toBeGreaterThanOrEqual((await bottom(bar)) - 1);

    expect(await bar.evaluate((e) => getComputedStyle(e).backdropFilter)).toContain("blur");
    const sepColor = () => bar.evaluate((e) => getComputedStyle(e).borderBottomColor);
    const bg = () => bar.evaluate((e) => getComputedStyle(e).backgroundColor);
    const transparent = "rgba(0, 0, 0, 0)";
    await expect.poll(sepColor).toBe(transparent);
    await expect.poll(bg).toBe(transparent);
    if (size.width === 1440) await page.screenshot({ path: `${SHOTS}/glass560-${TAG}-unscrolled.png`, clip: { x: 0, y: 0, width: 520, height: 420 } });

    // Scroll so an item sits under the bar.
    const target = aside.locator(".sidebar__item").nth(2);
    const ty = (await target.boundingBox())!.y;
    await scroller.evaluate((e, d) => (e.scrollTop = d), ty - (await bottom(bar)) + 8);
    await expect.poll(async () => (await target.boundingBox())!.y).toBeLessThan(await bottom(bar));
    const t = (await target.boundingBox())!;
    expect(t.y + t.height).toBeGreaterThan((await bar.boundingBox())!.y);
    await expect.poll(sepColor).not.toBe(transparent);
    await expect.poll(bg).not.toBe(transparent);
    if (size.width === 1440) await page.screenshot({ path: `${SHOTS}/glass560-${TAG}-scrolled.png`, clip: { x: 0, y: 0, width: 520, height: 420 } });

    await scroller.evaluate((e) => (e.scrollTop = 0));
    await expect.poll(sepColor).toBe(transparent);
  });
}
