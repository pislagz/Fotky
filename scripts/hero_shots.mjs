// Takes the two README screenshots from a running demo server (scripts/dev_demo.py).
// Run from web/: node ../scripts/hero_shots.mjs <outDir>. CC0 demo photos only (scripts/demo_photos.py).
import { createRequire } from "node:module";
const require = createRequire(`${process.cwd()}/package.json`);
const { chromium } = require("@playwright/test");

const base = process.env.DEMO_URL ?? "http://127.0.0.1:8000";
const out = process.argv[2] ?? "../docs/images";
const user = { username: "demo-user", password: "demo-user-pass-1" };

const browser = await chromium.launch();
for (const [name, opts] of [
  ["screen-iphone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }],
  ["screen-mac", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }],
]) {
  const ctx = await browser.newContext({ ...opts, baseURL: base });
  const page = await ctx.newPage();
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
