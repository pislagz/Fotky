// Takes the README screenshots from a running demo server (scripts/dev_demo.py).
// Run from web/: node ../scripts/hero_shots.mjs <outDir>. CC0 demo photos only (scripts/demo_photos.py).
// The iPhone shot gets a real iOS top inset: the CSS env(safe-area-inset-top) is rewritten to 59px in
// the served stylesheets, so the app content starts below the status bar that make_readme_art.py draws.
import { createRequire } from "node:module";
const require = createRequire(`${process.cwd()}/package.json`);
const { chromium } = require("@playwright/test");

const base = process.env.DEMO_URL ?? "http://127.0.0.1:8000";
const out = process.argv[2] ?? "../docs/images";
const user = { username: "demo-user", password: "demo-user-pass-1" };
const SAFE_TOP = 59;

const browser = await chromium.launch();
for (const [name, opts, inset] of [
  ["screen-iphone", { viewport: { width: 390, height: 830 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, SAFE_TOP],
  ["screen-iphone-dark", { viewport: { width: 390, height: 830 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: "dark" }, SAFE_TOP],
  ["screen-ipad", { viewport: { width: 834, height: 1194 }, deviceScaleFactor: 2, hasTouch: true }, 24],
  ["screen-mac", { viewport: { width: 1372, height: 784 }, deviceScaleFactor: 2 }, 0],
]) {
  const ctx = await browser.newContext({ ...opts, baseURL: base });
  const page = await ctx.newPage();
  if (inset) {
    await page.route("**/*.css", async (route) => {
      const res = await route.fetch();
      const css = (await res.text()).replace(/env\(\s*safe-area-inset-top[^)]*\)/g, `${inset}px`);
      await route.fulfill({ response: res, body: css });
    });
  }
  await page.goto("/");
  // Fresh demo servers show the "Who's watching?" picker; otherwise a plain form.
  const profile = page.getByText(user.username, { exact: true });
  if (await profile.waitFor({ timeout: 5000 }).then(() => true, () => false)) {
    await profile.click();
    await page.locator('input[type="password"]').fill(user.password);
  } else {
    await page.getByLabel("Username").fill(user.username);
    await page.getByLabel("Password").fill(user.password);
  }
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator('input[type="password"]').waitFor({ state: "detached" });
  await page.waitForLoadState("networkidle");
  // The grid opens at the newest photos, which leaves blank cells; scroll up so it is full.
  await page.evaluate(() => {
    const el = [...document.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY));
    if (el) el.scrollTop = Math.max(0, el.scrollTop - 700);
  });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${name}.png` });
  await ctx.close();
}
await browser.close();
