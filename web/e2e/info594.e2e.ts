import { type Page, expect, test } from "@playwright/test";

// #594: with Info open on the phone the photo is enlarged to cover the area
// above the sheet (iOS 27 Photos); no backdrop shows there, light or dark.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const OUT = "/home/rakazo/bots/cmw8ixbcpsvpwpemldnhqrcf4";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
}

for (const scheme of ["light", "dark"] as const) {
  for (const shape of ["portrait", "landscape"] as const) {
    test.describe(`${scheme} ${shape}`, () => {
      test.use({ colorScheme: scheme });

      test("photo covers the area above the Info sheet", async ({ page }, info) => {
        test.skip(info.project.name !== "iphone", "iphone only");
        await signIn(page);
        const cells = page.locator("img.mobile-library__cell");
        await expect(cells.first()).toBeVisible();
        const count = await cells.count();
        let pick = -1;
        for (let i = 0; i < count && pick < 0; i++) {
          const ok = await cells.nth(i).evaluate(
            (el, want) => {
              const img = el as HTMLImageElement;
              return want === "portrait" ? img.naturalHeight > img.naturalWidth : img.naturalWidth > img.naturalHeight;
            },
            shape,
          );
          if (ok) pick = i;
        }
        test.skip(pick < 0, `no ${shape} photo in the demo library`);
        await cells.nth(pick).click();
        await page.getByRole("button", { name: /^Info/ }).first().click();
        const sheet = page.getByTestId("viewer-info-sheet");
        await expect(sheet).toBeVisible();
        await page.waitForTimeout(700);
        const sheetTop = (await sheet.boundingBox())!.y;
        const photo = page.locator(".mobile-viewer__page--current .mobile-viewer__media, .mobile-viewer__page--current .viewer-still > img").first();
        const box = (await photo.boundingBox())!;
        // The visible photo spans the full width and reaches the sheet's top edge.
        expect(box.x).toBeLessThanOrEqual(1);
        expect(box.x + box.width).toBeGreaterThanOrEqual(389);
        expect(box.y).toBeLessThanOrEqual(0);
        expect(box.y + box.height).toBeGreaterThanOrEqual(sheetTop - 1);
        // No blur layer over the photo: nothing visible in the top 120px has a backdrop-filter.
        const blurred = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>("*")]
            .filter((el) => {
              const cs = getComputedStyle(el);
              const bf = cs.backdropFilter || cs.webkitBackdropFilter;
              if (!bf || bf === "none") return false;
              if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) return false;
              const r = el.getBoundingClientRect();
              if (!(r.width > 0 && r.height > 0 && r.top < 120 && r.bottom > 0)) return false;
              // Grid chrome stays mounted under the viewer; only count what is actually on top.
              const hit = document.elementFromPoint(
                Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1),
                Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1),
              );
              return !!hit && (el.contains(hit) || hit.contains(el));
            })
            .map((el) => el.className),
        );
        expect(blurred).toEqual([]);
        await page.screenshot({ path: `${OUT}/fix589c-${scheme}-${shape}.png` });
      });
    });
  }
}
