import { type Page, expect, test } from "@playwright/test";

// #595: with Info open, a swipe down that starts on the photo closes Info the
// same way dragging the sheet does (follows the finger, snaps closed past the
// threshold, springs back otherwise). Real touches over CDP, iPhone viewport.
const USER = { username: "demo-user", password: "demo-user-pass-1" };

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
}

const progress = (page: Page) =>
  page.getByTestId("mobile-viewer").evaluate((el) => Number((el as HTMLElement).style.getPropertyValue("--info-p") || 0));

test("swipe up opens Info, swipe down on the photo follows the finger and closes it", async ({ page, isMobile }, info) => {
  test.skip(!isMobile || info.project.name === "small");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await signIn(page);
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
  await page.locator(".mobile-library__cell").nth(4).tap();
  await expect(page.getByTestId("mobile-viewer")).toBeVisible();
  await page.waitForTimeout(800);

  const cdp = await page.context().newCDPSession(page);
  // Paced like a finger (~60 Hz), so velocity is realistic and a short pull is not a flick.
  const touch = async (type: string, x: number, y: number) => {
    await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    if (type === "touchMove") await page.waitForTimeout(16);
  };

  await touch("touchStart", 195, 700);
  for (let y = 700; y >= 300; y -= 20) await touch("touchMove", 195, y);
  await touch("touchEnd", 195, 300);
  await expect(page.getByTestId("viewer-info-sheet")).toBeVisible();
  await expect.poll(() => progress(page)).toBe(1);
  await page.waitForTimeout(500);

  // Start well inside the visible photo (above the cards). With #594 the photo is
  // zoomed to cover the strip above the sheet, so the stage's box starts above the
  // screen: clamp to the viewport.
  const stage = (await page.getByTestId("mobile-viewer-stage").boundingBox())!;
  const sheet = (await page.getByTestId("viewer-info-sheet").boundingBox())!;
  const x = 195;
  const y0 = Math.max(stage.y, 0) + 60;
  expect(y0).toBeLessThan(sheet.y - 20);

  // Short pull: follows the finger, then springs back open on release.
  await touch("touchStart", x, y0);
  for (let y = y0; y <= y0 + 60; y += 10) await touch("touchMove", x, y);
  expect(await progress(page)).toBeLessThan(1);
  expect(await progress(page)).toBeGreaterThan(0.5);
  await touch("touchEnd", x, y0 + 60);
  await expect.poll(() => progress(page)).toBe(1);
  await expect(page.getByTestId("viewer-info-sheet")).toBeVisible();

  // A swipe that starts in the top strip of the screen drives it too.
  await touch("touchStart", x, 15);
  for (let y = 15; y <= 75; y += 10) await touch("touchMove", x, y);
  expect(await progress(page)).toBeLessThan(1);
  await touch("touchEnd", x, 75);
  await expect.poll(() => progress(page)).toBe(1);

  // Long pull: past the threshold, Info closes and the viewer stays.
  await touch("touchStart", x, y0);
  for (let y = y0; y <= y0 + 500; y += 20) await touch("touchMove", x, y);
  expect(await progress(page)).toBeLessThan(0.4);
  await touch("touchEnd", x, y0 + 500);
  await expect(page.getByTestId("viewer-info-sheet")).toHaveCount(0);
  await expect(page.getByTestId("mobile-viewer")).toBeVisible();
  await cdp.detach();
});
