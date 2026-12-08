import { expect, test, type Page } from "@playwright/test";

// #601: the Library grid is as tall as the whole library from the counts, grey
// placeholders stand in for photos not loaded yet, and jumping the scrollbar
// loads the photos around that position.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/feat601";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("[data-asset-id]").first()).toBeVisible();
}

// Every photo id, oldest first, straight from the API.
async function allIdsOldestFirst(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const src = document.querySelector("img[src*='/api/libraries/']")!.getAttribute("src")!;
    const lib = /libraries\/(\d+)\//.exec(src)![1];
    const ids: string[] = [];
    let cursor: string | null = null;
    do {
      const url: string = `/api/libraries/${lib}/assets?limit=200${cursor ? `&cursor=${cursor}` : ""}`;
      const page = (await (await fetch(url)).json()) as { items: { id: string }[]; next_cursor: string | null };
      ids.push(...page.items.map((i) => i.id));
      cursor = page.next_cursor;
    } while (cursor);
    return ids.reverse();
  });
}

test("Library scroll height is the whole library; jumping to the middle loads that date (#601)", async ({ page }, info) => {
  test.skip(info.project.name === "small", "desktop and iPhone");
  const phone = info.project.name === "iphone";
  const scroller = page.locator(phone ? '[data-testid="library-scroll"]' : '[data-testid="desktop-library-grid"]');
  await signIn(page);
  if (!phone) await expect(page.getByRole("tab", { name: "All Photos", exact: true })).toBeVisible();
  const ids = await allIdsOldestFirst(page);
  const total = ids.length;
  expect(total).toBeGreaterThan(450); // more than two pages, or there is nothing to jump over

  // Row pitch and column count from what is on screen.
  const geometry = await scroller.evaluate((el) => {
    const tops = [...el.querySelectorAll<HTMLElement>("[data-asset-id]")]
      .map((c) => Math.round(c.getBoundingClientRect().top))
      .filter((v, i, all) => all.indexOf(v) === i)
      .sort((a, b) => a - b);
    const first = [...el.querySelectorAll<HTMLElement>("[data-asset-id]")].filter((c) => Math.round(c.getBoundingClientRect().top) === tops[0]);
    const columns = new Set(first.map((c) => Math.round(c.getBoundingClientRect().left))).size;
    return { pitch: tops[1] - tops[0], columns };
  });
  const rows = Math.ceil(total / geometry.columns);
  const expected = rows * geometry.pitch;
  // First open: the scrollbar already covers the whole library (±1 row; the phone adds its top inset).
  await expect.poll(() => scroller.evaluate((el) => el.scrollHeight)).toBeGreaterThan(expected - geometry.pitch);
  const height = await scroller.evaluate((el) => el.scrollHeight);
  expect(Math.abs(height - expected)).toBeLessThanOrEqual(geometry.pitch + (phone ? 160 : 0));
  // Still opens at the newest photos.
  await expect.poll(() => scroller.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(2);

  // Never thousands of DOM nodes, whatever the height.
  expect(await scroller.locator("img, [data-testid='placeholder-row']").count()).toBeLessThan(400);

  // Jump the scrollbar to 50%: placeholders first, then the photos around the middle.
  await scroller.evaluate((el) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  });
  await expect(page.locator("[data-testid='placeholder-row']").first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/feat601-${phone ? "mobile-placeholders" : "mac-placeholders"}.png` });

  const visibleIndexes = async () => {
    const found = await scroller.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return [...el.querySelectorAll<HTMLElement>("[data-asset-id]")]
        .filter((c) => {
          const r = c.getBoundingClientRect();
          return r.bottom > box.top && r.top < box.bottom;
        })
        .map((c) => c.dataset.assetId!);
    });
    return found.map((id) => ids.indexOf(id));
  };
  await expect.poll(async () => (await visibleIndexes()).length, { timeout: 8000 }).toBeGreaterThan(0);
  const indexes = await visibleIndexes();
  const middle = indexes.sort((a, b) => a - b)[Math.floor(indexes.length / 2)];
  expect(Math.abs(middle - total / 2)).toBeLessThan(total * 0.1);
  // Thumbnails decoded and faded in, so the shot shows photos and not grey tiles.
  await expect
    .poll(() => scroller.evaluate((el) => [...el.querySelectorAll<HTMLImageElement>("[data-asset-id] img, img[data-asset-id]")].filter((i) => i.complete && i.naturalWidth > 0).length), { timeout: 25000 })
    .toBeGreaterThan(3);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/feat601-${phone ? "mobile-middle" : "mac-middle"}.png` });
});
