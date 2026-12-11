import { mkdirSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";

// #611: closing the phone viewer with a one-finger swipe down must hand the
// photo back to its grid tile without a dark frame, like the Close button.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/fix611";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
}

interface Frame {
  t: number;
  viewer: boolean;
  tileVisible: boolean;
  tileImgLoaded: boolean;
  tileBg: string;
  top: string; // the topmost element at the tile's centre
  topIsLoadedImg: boolean;
  topState: string;
  bad: boolean;
}

// Samples every animation frame; "bad" = nothing loaded paints at the tile centre.
async function startSampler(page: Page, assetId: string) {
  await page.evaluate((id) => {
    const w = window as unknown as { __frames: Frame[]; __stop: boolean };
    w.__frames = [];
    w.__stop = false;
    const tile = document.querySelector<HTMLImageElement>(`[data-asset-id="${CSS.escape(id)}"]`)!;
    const tick = (t: number) => {
      const r = tile.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const img = tile; // the grid tile is the <img> itself (FadeImage)
      const stack = document.elementsFromPoint(x, y) as HTMLElement[];
      const top = stack[0];
      const tileShown = getComputedStyle(tile).visibility !== "hidden" && getComputedStyle(tile).opacity !== "0" && tile.complete && tile.naturalWidth > 0;
      // The flying photo's painted rectangle (object-fit: contain inside the
      // transformed <img> box) must cover the tile centre, and be opaque enough.
      let flying = false;
      for (const img of document.querySelectorAll<HTMLImageElement>(".mobile-viewer__page--current img")) {
        if (!img.complete || !img.naturalWidth || getComputedStyle(img).opacity === "0") continue;
        const b = img.getBoundingClientRect();
        const k = Math.min(b.width / img.naturalWidth, b.height / img.naturalHeight);
        const pw = img.naturalWidth * k;
        const ph = img.naturalHeight * k;
        const left = b.left + (b.width - pw) / 2;
        const topEdge = b.top + (b.height - ph) / 2;
        if (x >= left && x <= left + pw && y >= topEdge && y <= topEdge + ph) flying = true;
      }
      const topIsLoadedImg = tileShown || flying;
      w.__frames.push({
        t,
        viewer: !!document.querySelector(".mobile-viewer"),
        tileVisible: getComputedStyle(tile).visibility !== "hidden",
        tileImgLoaded: img.complete && img.naturalWidth > 0,
        tileBg: `${getComputedStyle(tile).backgroundColor} op=${getComputedStyle(tile).opacity} loaded=${tile.dataset.loaded}`,
        top: top ? `${top.tagName}.${top.className}` : "none",
        topIsLoadedImg,
        topState: stack.slice(0, 4).map((e) => `${e.tagName}.${String(e.className).split(" ")[0]}`).join(" > "),
        bad: !topIsLoadedImg,
      });
      if (!w.__stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, assetId);
}

// Frames before the release / click are the open viewer, not the hand-off.
const markRelease = (page: Page) => page.evaluate(() => ((window as unknown as { __mark: number }).__mark = (window as unknown as { __frames: unknown[] }).__frames.length));

async function stopSampler(page: Page): Promise<Frame[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __frames: Frame[]; __stop: boolean; __mark: number };
    w.__stop = true;
    return w.__frames.slice(w.__mark);
  });
}

async function openViewer(page: Page, scheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: scheme });
  await signIn(page);
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
  const cell = page.locator(".mobile-library__cell").nth(3);
  await expect(cell).toBeVisible();
  await page.waitForFunction(() => (() => { const i = document.querySelectorAll<HTMLImageElement>("img.mobile-library__cell")[3]; return !!i && i.complete && i.naturalWidth > 0; })());
  const id = (await page.locator("[data-asset-id]").nth(3).getAttribute("data-asset-id"))!;
  await cell.click();
  await expect(page.locator(".mobile-viewer")).toBeVisible();
  await expect(page.locator(".mobile-viewer__page--current img").first()).toHaveJSProperty("complete", true);
  await page.waitForTimeout(900);
  return id;
}

async function swipeDown(page: Page, shot?: (n: string) => Promise<void>) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, pts: [number, number][]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const vw = page.viewportSize()!.width;
  await send("touchStart", [[vw / 2, 300]]);
  for (let i = 1; i <= 12; i++) {
    await send("touchMove", [[vw / 2, 300 + i * 24]]);
    await page.waitForTimeout(16);
    if (i === 8 && shot) await shot("mid-swipe");
  }
  await markRelease(page);
  await send("touchEnd", []);
}

for (const scheme of ["light", "dark"] as const) {
  for (const how of ["swipe", "button"] as const) {
    test(`${how} close leaves no dark frame on the tile (${scheme}) (#611)`, async ({ page }, info) => {
      test.skip(info.project.name !== "iphone", "iPhone layout only");
      mkdirSync(SHOTS, { recursive: true });
      const id = await openViewer(page, scheme);
      await startSampler(page, id);
      if (how === "swipe") {
        await swipeDown(page, async (n) => {
          await page.screenshot({ path: `${SHOTS}/fix611-${n}-${scheme}.png` });
        });
        // Just before landing: poll until the zoom is mostly done.
        await page.waitForTimeout(200);
        await page.screenshot({ path: `${SHOTS}/fix611-before-landing-${scheme}.png` });
      } else {
        await markRelease(page);
        await page.getByRole("button", { name: "Close" }).click();
      }
      await expect(page.locator(".mobile-viewer")).toHaveCount(0);
      await page.waitForTimeout(500);
      const frames = (await stopSampler(page));
      // Only frames from the start of the close (viewer present) matter.
      const bad = frames.filter((f) => f.bad);
      console.log(how, scheme, "frames", frames.length, "bad", bad.length, JSON.stringify(bad.slice(0, 3)));
      await page.screenshot({ path: `${SHOTS}/fix611-grid-after-${how}-${scheme}.png` });
      expect(frames.length).toBeGreaterThan(5);
      expect(bad, JSON.stringify(bad.slice(0, 3))).toHaveLength(0);
    });
  }
}
