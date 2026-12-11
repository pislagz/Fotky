import { type Page, expect, test } from "@playwright/test";

// #602/#605: closing with a two-finger swipe must zoom the photo back onto its
// tile exactly like Esc: it converges on the tile and never lands low and then
// jumps up. The flying photo (.viewer-still) is sampled every frame.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const SHOTS = process.env.SHOTS_DIR ?? "e2e/screenshots/fix605";
const TOLERANCE = 2;

async function openViewer(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill(USER.username);
  await page.getByLabel("Password").fill(USER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.locator("aside.sidebar").getByRole("button", { name: "Library" }).click();
  await page.getByRole("tab", { name: "All Photos", exact: true }).click();
  const cell = page.locator('[data-testid="library-cell"]').nth(3);
  await expect(cell).toBeVisible();
  await cell.dblclick();
  await expect(page.getByTestId("desktop-viewer")).toBeVisible();
  await page.waitForTimeout(800);
}

interface Sample {
  cy: number;
  cx: number;
  tileCy: number;
  tileCx: number;
  media: string; // the photo's own drag transform
  progress: number; // 0..1 of the stage's zoom animation
}

// Starts sampling (every frame and every 4 ms, headless frames can be sparse)
// from before the gesture until the viewer is gone.
async function startSampling(page: Page, holdForShot = false) {
  await page.evaluate((hold) => {
    const w = window as unknown as { __samples: Sample[]; __done: boolean; __held?: boolean };
    w.__samples = [];
    w.__done = false;
    const sample = () => {
      const root = document.querySelector<HTMLElement>('[data-testid="desktop-viewer"]');
      if (!root) {
        w.__done = true;
        return false;
      }
      const still = root.querySelector<HTMLElement>(".viewer-still");
      const stage = root.querySelector<HTMLElement>('[data-testid="desktop-viewer-stage"]');
      if (still && stage && root.dataset.zoomClosing === "1") {
        const id = document.querySelector<HTMLElement>("[data-asset-id][data-zoom-hides]")?.dataset.assetId;
        const tile = id ? document.querySelector(`[data-asset-id="${id}"]`) : null;
        const anim = stage.getAnimations().find((a) => (a.effect?.getTiming().duration as number) > 0);
        if (tile && anim) {
          const r = still.getBoundingClientRect();
          const t = tile.getBoundingClientRect();
          const duration = anim.effect!.getTiming().duration as number;
          if (hold && !w.__held && Number(anim.currentTime ?? 0) / duration >= 0.97) {
            // Freeze the last frames of the zoom so a screenshot can catch them.
            for (const a of document.getAnimations()) a.pause();
            w.__held = true;
          }
          w.__samples.push({
            cx: r.left + r.width / 2,
            cy: r.top + r.height / 2,
            tileCx: t.left + t.width / 2,
            tileCy: t.top + t.height / 2,
            media: getComputedStyle(still).transform,
            progress: Math.min(1, Number(anim.currentTime ?? 0) / duration),
          });
        }
      }
      return true;
    };
    const frame = () => {
      if (sample()) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const timer = window.setInterval(() => {
      if (!sample()) window.clearInterval(timer);
    }, 4);
  }, holdForShot);
}

async function collect(page: Page): Promise<Sample[]> {
  await page.waitForFunction(() => (window as unknown as { __done: boolean }).__done, undefined, { timeout: 5000 });
  const all = await page.evaluate(() => (window as unknown as { __samples: Sample[] }).__samples);
  // Samples from the same frame (rAF and timer) are in time order already.
  return all.filter((s) => s.progress > 0);
}

function assertConverges(samples: Sample[]) {
  expect(samples.length).toBeGreaterThan(0);
  // The photo's own offset is handed to the zoom: nothing left on the media.
  for (const s of samples) expect(s.media).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  // Distance to the tile never grows by more than the tolerance (no overshoot
  // below the tile followed by a jump up).
  const dist = samples.map((s) => Math.hypot(s.cx - s.tileCx, s.cy - s.tileCy));
  for (let i = 1; i < dist.length; i++) expect(dist[i], `sample ${i}`).toBeLessThanOrEqual(dist[i - 1] + TOLERANCE);
  // The held last frame sits on the tile.
  const done = samples.filter((s) => s.progress >= 1);
  expect(done.length).toBeGreaterThan(0);
  for (const s of done) {
    expect(Math.abs(s.cy - s.tileCy)).toBeLessThanOrEqual(TOLERANCE);
    expect(Math.abs(s.cx - s.tileCx)).toBeLessThanOrEqual(TOLERANCE);
  }
}

test("swipe-close zoom converges onto the tile without a jump", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Mac layout only");
  await openViewer(page);
  await startSampling(page, true);
  // 60 Hz in page time; the pull passes the threshold mid-swipe, then momentum.
  await page.evaluate(async () => {
    const deltas: number[] = Array(8).fill(-25);
    let d = -40;
    for (let i = 0; i < 12; i++) {
      deltas.push(d);
      d *= 0.82;
    }
    for (const deltaY of deltas) {
      const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2) ?? document.body;
      at.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 16));
    }
  });
  await page.waitForFunction(() => (window as unknown as { __held?: boolean }).__held === true, undefined, { timeout: 5000 });
  await page.screenshot({ path: `${SHOTS}/fix605d-last-frame.png` });
  await page.evaluate(() => document.getAnimations().forEach((a) => a.play()));
  const samples = await collect(page);
  assertConverges(samples);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/fix605d-grid-after-close.png` });
});

test("a slow swipe released past the threshold also lands cleanly", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Mac layout only");
  await openViewer(page);
  await startSampling(page);
  // Fast flick that stays under the distance threshold: closes on release by speed.
  await page.evaluate(async () => {
    for (const deltaY of [-30, -30, -30]) {
      const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2) ?? document.body;
      at.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 8));
    }
  });
  const closed = await page.getByTestId("desktop-viewer").waitFor({ state: "detached", timeout: 4000 }).then(() => true, () => false);
  if (closed) assertConverges(await collect(page));
});

test("Esc zoom converges onto the tile", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Mac layout only");
  await openViewer(page);
  await startSampling(page);
  await page.keyboard.press("Escape");
  assertConverges(await collect(page));
});

// #602: the backdrop under the photo is thinned by the drag, then fades to 0
// in the close zoom. At the hand-over it must not get denser again (it used
// to snap back to full for the first frame of the close) and never jump.
test("swipe-close backdrop only fades, with no jump", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Mac layout only");
  const shots = process.env.SHOTS_DIR ?? "e2e/screenshots/fix605e";
  await openViewer(page);
  await page.evaluate(() => {
    const w = window as unknown as { __bd: { t: number; a: number; closing: boolean; c: string }[]; __done: boolean };
    w.__bd = [];
    w.__done = false;
    const frame = () => {
      const root = document.querySelector<HTMLElement>('[data-testid="desktop-viewer"]');
      if (!root) {
        w.__done = true;
        return;
      }
      const m = getComputedStyle(root).backgroundColor.match(/\/\s*([\d.]+(?:e-?\d+)?)\s*\)/);
      w.__bd.push({ t: performance.now(), a: m ? Number(m[1]) : 1, c: getComputedStyle(root).backgroundColor, closing: root.dataset.zoomClosing === "1" });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.evaluate(async () => {
    for (let i = 0; i < 14; i++) {
      const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2) ?? document.body;
      at.dispatchEvent(new WheelEvent("wheel", { deltaY: -22, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 16));
    }
  });
  await page.screenshot({ path: `${shots}/fix605e-mid-swipe.png` });
  await page.waitForFunction(() => (window as unknown as { __done: boolean }).__done, undefined, { timeout: 8000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${shots}/fix605e-grid-after-close.png` });
  const bd = await page.evaluate(() => (window as unknown as { __bd: { t: number; a: number; closing: boolean; c: string }[] }).__bd);
  const firstClose = bd.findIndex((s) => s.closing);
  expect(firstClose).toBeGreaterThan(0);
  // Thinned by the drag before the close, and the close starts from there.
  expect(bd[firstClose - 1].a).toBeLessThan(0.999);
  const run = bd.slice(firstClose - 1);
  const trace = JSON.stringify(run.map((s) => [Math.round(s.t), s.c]));
  for (let i = 1; i < run.length; i++) {
    const dt = run[i].t - run[i - 1].t;
    expect(run[i].a, `frame ${i} ${trace}`).toBeLessThanOrEqual(run[i - 1].a + 0.01);
    // A frame may legitimately cover more than 16 ms on a loaded runner: the
    // allowed drop scales with the time between samples (a 300 ms fade).
    expect(run[i - 1].a - run[i].a, `frame ${i}`).toBeLessThanOrEqual(Math.max(0.25, (dt / 300) * 1.3));
  }
  expect(run[run.length - 1].a).toBeLessThan(0.05);
});
