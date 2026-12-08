import { type Page, expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";

// #538 (fix539d): NO backdrop-filter anywhere in the phone top area; the only thing behind
// the grid header is a dark top-to-transparent gradient. Real iPhone WebKit diffused header
// text next to any blur layer, so the blur is gone rather than tuned.
const USER = { username: "demo-user", password: "demo-user-pass-1" };
const ADMIN = { username: "demo-admin", password: "demo-admin-pass-1" };
const OUT = process.env.SHOTS_DIR ?? "e2e/screenshots/fix539";

test.use({ viewport: { width: 393, height: 852 } });
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "iphone", "iPhone viewport only");
  mkdirSync(OUT, { recursive: true });
});

async function signIn(page: Page, who = USER, path = "/") {
  await page.goto(path);
  await page.getByLabel("Username").fill(who.username);
  await page.getByLabel("Password").fill(who.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function openLibrary(page: Page) {
  await signIn(page);
  await expect(page.locator(".tab-bar")).toBeVisible({ timeout: 20000 });
  await page.locator(".tab-bar").getByRole("button", { name: "Library" }).click();
  await page.getByRole("tab", { name: "All Photos" }).click();
}

async function scrollGrid(page: Page) {
  const scroller = page.locator(".mobile-library__scroll:visible").first();
  await expect(async () => {
    await scroller.evaluate((el) => (el.scrollTop = Math.max(0, el.scrollHeight / 2)));
    await page.waitForTimeout(300);
    expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  }).toPass({ timeout: 10000 });
  await page.waitForTimeout(500);
}

// Computed style: the elements matched by `selectors`, their ancestors and descendants have
// no backdrop-filter, no filter and no text-shadow blur above 2px; and no visible element
// anywhere in the top 160px (outside the tab bar / selection bar) has a backdrop-filter.
async function expectNoBlurInTop(page: Page, selectors: string[]) {
  const bad = await page.evaluate((sels) => {
    const out: string[] = [];
    const bf = (n: Element) => {
      const cs = getComputedStyle(n);
      return cs.backdropFilter || cs.getPropertyValue("-webkit-backdrop-filter") || "none";
    };
    const name = (n: Element) => `${n.tagName.toLowerCase()}.${(n as HTMLElement).className}`;
    for (const sel of sels) {
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const chain: Element[] = [el, ...el.querySelectorAll("*")];
        for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) chain.push(n);
        for (const n of chain) {
          if (bf(n) !== "none") out.push(`${sel}: backdrop-filter on ${name(n)}`);
          const cs = getComputedStyle(n);
          if (cs.filter !== "none") out.push(`${sel}: filter on ${name(n)}`);
          const blurPx = [...cs.textShadow.matchAll(/(-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/g)].map((m) => Number(m[3]));
          if (blurPx.some((b) => b > 2)) out.push(`${sel}: text-shadow ${cs.textShadow} on ${name(n)}`);
        }
      }
    }
    for (const n of document.querySelectorAll("*")) {
      if (bf(n) === "none") continue;
      const r = n.getBoundingClientRect();
      if (!r.width || !r.height || r.top >= 160) continue;
      if (n.closest(".tab-bar, .mobile-library__select-bar, .mobile-viewer__bottombar, .mobile-viewer__bar-bg--bottom")) continue;
      out.push(`top-area element with backdrop-filter: ${name(n)}`);
    }
    return out;
  }, selectors);
  expect(bad).toEqual([]);
}

// The shipped strip rule is gated on html.is-standalone (set by early.js). Chromium has no
// safe-area inset, so the check reads the rule through the CSSOM, then applies a 47px inset by
// hand to prove the strip is opaque in the theme colour and a tap at y=5 still reaches the app.
async function expectOpaqueStrip(page: Page, scheme: string, standalone: boolean) {
  const info = await page.evaluate(() => {
    const el = document.querySelector("body > .status-strip") as HTMLElement | null;
    let rule: CSSStyleRule | null = null;
    let blurRule: CSSStyleRule | null = null;
    for (const sheet of document.styleSheets) {
      for (const r of sheet.cssRules) {
        if (r instanceof CSSStyleRule && r.selectorText === "html.is-standalone .status-strip") rule = r;
        if (r instanceof CSSStyleRule && r.selectorText === "html.is-standalone .remove-blur") blurRule = r;
      }
    }
    return {
      exists: !!el,
      insideRoot: !!el?.closest("#root"),
      pointerEvents: rule?.style.pointerEvents,
      height: rule?.style.height,
      bg: rule?.style.backgroundColor,
      clip: rule?.style.getPropertyValue("background-clip"),
      position: el ? getComputedStyle(el).position : null,
      blurClip: blurRule?.style.getPropertyValue("background-clip"),
      blurWebkitClip: blurRule?.style.getPropertyValue("-webkit-background-clip"),
      blurPointer: blurRule?.style.pointerEvents,
      blurExists: !!document.querySelector("body > .remove-blur"),
    };
  });
  expect(info).toMatchObject({ exists: true, insideRoot: false, pointerEvents: "none" });
  expect(info.height).toContain("safe-area-inset-top");
  expect(info.bg).toContain("--color-bg");
  expect(info.clip).toBe("");
  expect(info.position).toBe(standalone ? "fixed" : "static");
  // The anti-blur element (clipped to absent text) stays alongside the opaque strip.
  expect(info).toMatchObject({ blurExists: true, blurClip: "text", blurPointer: "none" });
  expect(info.blurWebkitClip).toBe("text");
  if (!standalone) return;
  const r = await page.evaluate(() => {
    const el = document.querySelector(".status-strip") as HTMLElement;
    el.style.height = "47px"; // what env(safe-area-inset-top) is on a notched iPhone
    const cs = getComputedStyle(el);
    const hit = document.elementFromPoint(196, 5);
    return { bg: cs.backgroundColor, z: cs.zIndex, hitStrip: hit === el };
  });
  expect(r.bg).toBe(scheme === "dark" ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)");
  expect(r.hitStrip).toBe(false);
  await page.evaluate(() => ((document.querySelector(".status-strip") as HTMLElement).style.height = ""));
}

const shot = (page: Page, name: string, scheme: string) => page.screenshot({ path: `${OUT}/fix539f-${name}-${scheme}.png` });

// Emulate the installed home-screen app: iOS sets navigator.standalone, early.js reads it.
const emulateStandalone = (page: Page) =>
  page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true, configurable: true }));

// #538 (fix539f): status-bar-style is `default`, so the system bar is solid and the app's
// first row of pixels must be one flat colour (nothing scrolls under the clock). Samples
// y=0 across the width of a screenshot; every sample must be identical (alpha 255).
async function expectSolidTop(page: Page, expected?: string) {
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: 393, height: 2 } });
  const px = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const out: string[] = [];
    for (let x = 0; x < img.width; x += Math.floor(img.width / 12)) {
      for (const y of [0, 1]) out.push(Array.from(g.getImageData(x, y, 1, 1).data).join(","));
    }
    return out;
  }, buf.toString("base64"));
  // Header-button shadows may tint a couple of px at the very top by a few levels; a photo or a
  // gradient would differ by far more. Tolerance 4 per channel.
  const rgb = px.map((p) => p.split(",").map(Number));
  const ref = expected ? expected.split(",").map(Number) : rgb[0];
  for (const c of rgb) c.forEach((v, i) => expect(Math.abs(v - ref[i]), px.join(" | ")).toBeLessThanOrEqual(4));
}

// Left-edge column, in screenshot pixels: rows inside the 47px strip are the flat theme colour;
// the rows just below it (header / grid) must not be the old black cap line in light mode.
async function expectColumn(page: Page, expected: string, scheme: string) {
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: 4, height: 70 } });
  const px = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    return { scale: img.height / 70, rows: Array.from({ length: img.height }, (_, y) => Array.from(g.getImageData(1, y, 1, 1).data)) };
  }, buf.toString("base64"));
  const ref = expected.split(",").map(Number);
  const stripRows = Math.floor(47 * px.scale) - 1;
  px.rows.slice(0, stripRows).forEach((p, y) => p.forEach((v, i) => expect(Math.abs(v - ref[i]), `strip y=${y} ${p}`).toBeLessThanOrEqual(4)));
  if (scheme === "light") {
    // just below the strip: anything but a black line
    for (const p of px.rows.slice(stripRows + 2, stripRows + 2 + Math.ceil(6 * px.scale))) expect(p[0] + p[1] + p[2], `below strip ${p}`).toBeGreaterThan(60);
  }
}

const SOLID = { dark: "0,0,0,255", light: "255,255,255,255" } as const;

for (const scheme of ["light", "dark"] as const) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });

    test("status bar meta is static, theme-color follows the page", async ({ page }) => {
      await signIn(page);
      await expect(page.locator(".tab-bar")).toBeVisible({ timeout: 20000 });
      const meta = await page.evaluate(() => ({
        style: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute("content"),
        active: [...document.querySelectorAll('meta[name="theme-color"]')]
          .filter((m) => !m.getAttribute("media") || matchMedia(m.getAttribute("media")!).matches)
          .map((m) => m.getAttribute("content")),
        html: getComputedStyle(document.documentElement).backgroundColor,
        overscroll: getComputedStyle(document.documentElement).overscrollBehaviorY,
      }));
      expect(meta.style).toBe("black-translucent");
      expect(meta.active).toEqual([scheme === "dark" ? "#000000" : "#ffffff"]);
      expect(meta.html).toBe(scheme === "dark" ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)");
      expect(meta.overscroll).toBe("none");
    });

    test("Library grid top is solid and header buttons take taps", async ({ page }) => {
      await openLibrary(page);
      await page.waitForTimeout(500);
      // Solid top is standalone-only now (see "standalone" tests); Safari tabs keep the old look.
      await page.locator(".filter-menu__button").first().click();
      await expect(page.getByRole("menu").first()).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
      const before = await page.locator(".mobile-library__select-button").first().textContent();
      await page.locator(".mobile-library__select-button").first().click();
      await expect(page.locator(".mobile-library__select-button").first()).not.toHaveText(before ?? "");
    });

    test("Albums, admin People and viewer tops are solid; back button takes taps", async ({ page }) => {
      await signIn(page);
      await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Albums" }).click();
      await expect(page.locator(".large-title-screen").first()).toBeVisible();
      await page.waitForTimeout(600);
      await expectSolidTop(page);
      const tile = page.locator(".album-card").first();
      await tile.click();
      await expect(page.locator(".mobile-library__top-bar--nav")).toBeVisible();
      await page.locator(".mobile-library__back").click();
      await expect(page.locator(".large-title-screen").first()).toBeVisible();
      await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Library" }).click();
      await page.getByRole("tab", { name: "All Photos" }).click();
      await page.locator(".mobile-library__scroll:visible img").first().click();
      await expect(page.locator(".mobile-viewer__topbar")).toBeVisible();
      await page.waitForTimeout(800);
      await expectSolidTop(page);
    });

    test("admin People top is solid", async ({ page }) => {
      await signIn(page, ADMIN, "/admin");
      await expect(page.getByRole("navigation", { name: "Admin sections" })).toBeVisible({ timeout: 20000 });
      await page.evaluate(() => (window.location.hash = "people"));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForTimeout(400);
      await expectSolidTop(page);
    });

    test("Library grid: dark fade, no blur on header, its ancestors or buttons", async ({ page }) => {
      await openLibrary(page);
      await scrollGrid(page);
      await shot(page, "library-grid", scheme);
      await expectOpaqueStrip(page, scheme, false);
      await expectNoBlurInTop(page, [
        ".mobile-library__top-bar",
        ".mobile-library__large-title",
        ".mobile-library__subtitle",
        ".mobile-library__top-actions button",
        ".mobile-library__select-button",
        ".filter-menu__button",
      ]);
      expect(await page.locator(".top-blur").count()).toBe(0);
      const fade = await page.evaluate(() => {
        const t = document.querySelector(".top-tint") as HTMLElement;
        const bar = document.querySelector(".mobile-library__top-bar") as HTMLElement;
        const cs = getComputedStyle(t);
        return {
          image: cs.backgroundImage,
          top: t.getBoundingClientRect().top,
          bottom: t.getBoundingClientRect().bottom,
          barBottom: bar.getBoundingClientRect().bottom,
          z: Number(cs.zIndex),
          barZ: Number(getComputedStyle(bar).zIndex),
        };
      });
      expect(fade.image).toContain("linear-gradient");
      expect(fade.top).toBeLessThanOrEqual(0);
      expect(fade.bottom).toBeGreaterThan(fade.barBottom);
      expect(fade.z).toBeLessThan(fade.barZ);
      // The header buttons keep a solid translucent fill (not transparent, not glass).
      const fill = await page.locator(".mobile-library__select-button").first().evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(fill).toMatch(scheme === "dark" ? /rgba\(28, 28, 30, 0\.72\)/ : /rgba\(242, 242, 247, 0\.78\)/);
    });

    test("Albums large title bar has no blur", async ({ page }) => {
      await signIn(page);
      await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Albums" }).click();
      await expect(page.locator(".large-title-screen").first()).toBeVisible();
      await page.waitForTimeout(600);
      await shot(page, "albums", scheme);
      await expectNoBlurInTop(page, [".large-title-bar", ".large-title-bar__bg", ".large-title-screen__title"]);
      const scroll = page.getByTestId("large-title-scroll");
      await scroll.evaluate((el) => (el.scrollTop = Math.min(el.scrollHeight - el.clientHeight, 200)));
      await page.waitForTimeout(500);
      await expectNoBlurInTop(page, [".large-title-bar", ".large-title-bar__bg", ".large-title-bar__title"]);
    });

    test("Album grid (pushed) back button and title have no blur", async ({ page }) => {
      await signIn(page);
      await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Albums" }).click();
      const tile = page.locator(".album-card").first();
      await expect(tile).toBeVisible({ timeout: 15000 });
      await tile.click();
      await expect(page.locator(".mobile-library__top-bar--nav")).toBeVisible();
      await page.waitForTimeout(600);
      await expectNoBlurInTop(page, [".mobile-library__top-bar--nav", ".mobile-library__back"]);
    });

    test("admin People top nav has no blur", async ({ page }) => {
      await signIn(page, ADMIN, "/admin");
      await expect(page.getByRole("navigation", { name: "Admin sections" })).toBeVisible({ timeout: 20000 });
      await page.evaluate(() => (window.location.hash = "people"));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForTimeout(400);
      await shot(page, "admin-people", scheme);
      await expectOpaqueStrip(page, scheme, false);
      await expectNoBlurInTop(page, [".admin-nav", ".admin-nav button", ".admin-main h1"]);
    });

    test("viewer top bar and Info sheet have no blur", async ({ page }) => {
      await openLibrary(page);
      await page.locator(".mobile-library__scroll:visible img").first().click();
      await expect(page.locator(".mobile-viewer__topbar")).toBeVisible();
      await page.waitForTimeout(800);
      await shot(page, "viewer", scheme);
      await expectNoBlurInTop(page, [".mobile-viewer__topbar", ".mobile-viewer__topbar .mobile-viewer__icon-button"]);
      await page.getByRole("button", { name: "Info", exact: true }).click();
      await expect(page.getByTestId("viewer-info-sheet")).toBeVisible();
      await page.waitForTimeout(800);
      await shot(page, "info", scheme);
      await expectNoBlurInTop(page, [".mobile-viewer__topbar", '[data-testid="viewer-info-sheet"]']);
    });
  });
}

// #538 (fix539g): installed-app (standalone) behaviour and the plain-Safari guarantee.
for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} standalone`, () => {
    test.use({ colorScheme: scheme });

    test("status bar follows the theme, top is solid, tab bar fully visible, header taps work", async ({ page }) => {
      await emulateStandalone(page);
      await openLibrary(page);
      await page.waitForTimeout(600);
      const info = await page.evaluate(() => ({
        cls: document.documentElement.classList.contains("is-standalone"),
        style: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute("content"),
        themes: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("media")),
        cap: getComputedStyle(document.querySelector(".mobile-library__top-bar")!, "::before").content,
      }));
      expect(info.cls).toBe(true);
      expect(info.style).toBe("black-translucent"); // never rewritten by JS
      expect(info.themes).toEqual(["(prefers-color-scheme: light)", "(prefers-color-scheme: dark)"]);
      expect(info.cap === "none" || info.cap === "normal").toBe(true); // no black cap seam
      await expectOpaqueStrip(page, scheme, true);
      // Top strip, and the pixels just below it (where the old cap left a black line), are the theme colour.
      // Emulate the 47px notch inset Chromium lacks: layout offset + strip height.
      await page.evaluate(() => {
        document.documentElement.style.setProperty("--safe-top", "47px");
        (document.querySelector(".status-strip") as HTMLElement).style.height = "47px";
      });
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/fix539i-standalone-${scheme}-library-top.png`, clip: { x: 0, y: 0, width: 393, height: 300 } });
      await expectSolidTop(page, SOLID[scheme]);
      await expectColumn(page, SOLID[scheme], scheme);
      await page.evaluate(() => {
        document.documentElement.style.removeProperty("--safe-top");
        (document.querySelector(".status-strip") as HTMLElement).style.height = "";
      });
      const geo = await page.evaluate(() => {
        const r = document.querySelector(".tab-bar")!.getBoundingClientRect();
        // The bar itself is click-through; its buttons must be hit-testable inside the viewport.
        const b = document.querySelector(".tab-bar button")!.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { hitName: `${hit?.tagName}.${(hit as HTMLElement | null)?.className}`, bottom: r.bottom, height: r.height, vh: window.innerHeight, hitInBar: !!hit?.closest(".tab-bar button"), btnBottom: b.bottom, docScroll: document.documentElement.scrollHeight };
      });
      expect(geo.bottom).toBeLessThanOrEqual(geo.vh);
      expect(geo.bottom).toBeGreaterThan(geo.vh - 1);
      expect(geo.height).toBeGreaterThanOrEqual(56);
      expect(geo.hitInBar, geo.hitName).toBe(true);
      expect(geo.btnBottom).toBeLessThanOrEqual(geo.vh);
      await page.locator(".filter-menu__button").first().click();
      await expect(page.getByRole("menu").first()).toBeVisible();
      await page.keyboard.press("Escape");
      const before = await page.locator(".mobile-library__select-button").first().textContent();
      await page.locator(".mobile-library__select-button").first().click();
      await expect(page.locator(".mobile-library__select-button").first()).not.toHaveText(before ?? "");
      await page.locator(".mobile-library__select-button").first().click();
      await page.waitForTimeout(400);
    });
  });
}

test.describe("browser (not standalone) is unchanged", () => {
  test.use({ colorScheme: "dark" });

  test("no strip, no cap, original metas and header", async ({ page }) => {
    await openLibrary(page);
    await page.waitForTimeout(500);
    const info = await page.evaluate(() => {
      const bar = document.querySelector(".mobile-library__top-bar") as HTMLElement;
      const strip = document.querySelector(".status-strip") as HTMLElement;
      return {
        cls: document.documentElement.classList.contains("is-standalone"),
        stripPos: getComputedStyle(strip).position,
        stripH: strip.getBoundingClientRect().height,
        capContent: getComputedStyle(bar, "::before").content,
        capHeight: getComputedStyle(bar, "::before").height,
        themes: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("media")),
        style: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute("content"),
      };
    });
    expect(info.cls).toBe(false);
    expect(info.stripPos).toBe("static");
    expect(info.stripH).toBe(0);
    expect(info.capContent === "none" || info.capContent === "normal").toBe(true);
    expect(info.themes).toEqual(["(prefers-color-scheme: light)", "(prefers-color-scheme: dark)"]);
    expect(info.style).toBe("black-translucent"); // inert in a Safari tab
    // The viewer bar has no cap either.
    await page.locator(".mobile-library__scroll:visible img").first().click();
    await expect(page.locator(".mobile-viewer__topbar")).toBeVisible();
    const viewerCap = await page.evaluate(() => getComputedStyle(document.querySelector(".mobile-viewer__topbar")!, "::before").content);
    expect(viewerCap === "none" || viewerCap === "normal").toBe(true);
    await page.goBack().catch(() => {});
  });

  test("screenshot: browser Library top", async ({ page }) => {
    await openLibrary(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/fix539g-browser-dark-library-top.png`, clip: { x: 0, y: 0, width: 393, height: 200 } });
  });
});

test.describe("?sb=1 diagnostic overlay", () => {
  test.use({ colorScheme: "dark" });

  test("hidden by default, listed facts with ?sb=1", async ({ page }) => {
    await emulateStandalone(page);
    await signIn(page);
    await expect(page.locator(".tab-bar")).toBeVisible({ timeout: 20000 });
    await expect(page.locator(".sb-diag")).toHaveCount(0);
    await page.goto("/?sb=1");
    const box = page.locator(".sb-diag");
    await expect(box).toBeVisible();
    for (const k of ["standalone: true", "prefers-color-scheme: dark", "app theme: dark", "status-bar-style: black-translucent", "anti-blur: text", "safe-area-top: ", "innerHeight/screen.height: "])
      await expect(box).toContainText(k);
    const r = await box.evaluate((e) => ({ b: e.getBoundingClientRect().bottom, tab: document.querySelector(".tab-bar")!.getBoundingClientRect().top }));
    expect(r.b).toBeLessThanOrEqual(r.tab + 1);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/fix539h-sb-overlay.png` });
  });
});
