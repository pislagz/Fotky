import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// #538: CSS-only strip that stops the iOS 27 standalone status-bar blur. Static markup outside
// React so it exists before JS and is never unmounted. The CSS lives in the linked early.css
// because the CSP is style-src 'self'.
const html = readFileSync(join(__dirname, "../index.html"), "utf8");
const css = readFileSync(join(__dirname, "../public/early.css"), "utf8");

it("index.html has .remove-blur as a direct body child before #root", () => {
  const body = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
  expect(body).toMatch(/^\s*<div class="remove-blur" aria-hidden="true"><\/div>\s*<div class="status-strip" aria-hidden="true"><\/div>/);
  expect(body.indexOf("remove-blur")).toBeLessThan(body.indexOf('id="root"'));
  expect(body.match(/<div class="remove-blur"[^>]*><\/div>/)).not.toBeNull();
});

it("strip is standalone-only, fixed, safe-area tall, click-through and OPAQUE in the theme colour", () => {
  const m = css.match(/html\.is-standalone \.status-strip \{([^}]*)\}/);
  expect(m).not.toBeNull();
  const rule = m![1];
  expect(rule).toMatch(/position: fixed;/);
  expect(rule).toMatch(/height: env\(safe-area-inset-top, 0px\);/);
  expect(rule).toMatch(/pointer-events: none;/);
  expect(rule).toMatch(/z-index: 2147483647;/);
  expect(rule).toMatch(/background-color: var\(--color-bg, Canvas\);/);
  expect(rule).not.toMatch(/background-clip/);
});

it("anti-blur element: standalone-only, fixed, click-through, background clipped to (absent) text, never opaque-painting", () => {
  const m = css.match(/html\.is-standalone \.remove-blur \{([^}]*)\}/);
  expect(m).not.toBeNull();
  const rule = m![1];
  expect(rule).toMatch(/position: fixed;/);
  expect(rule).toMatch(/pointer-events: none;/);
  expect(rule).toMatch(/-webkit-background-clip: text;/);
  expect(rule).toMatch(/(?<!-)background-clip: text;/);
});

it("?sb=1 diagnostic is styled but only exists when requested", () => {
  expect(css).toMatch(/\.sb-diag \{[^}]*position: fixed;[^}]*left: 8px;/);
  expect(css).toMatch(/\.sb-diag \{[^}]*bottom: calc\(env\(safe-area-inset-bottom, 0px\) \+ 96px\)/);
  expect(html).not.toContain("sb-diag");
});

const js = readFileSync(join(__dirname, "../public/early.js"), "utf8");
const phone = readFileSync(join(__dirname, "shell/phone27.css"), "utf8");

it("early.js only adds the class (and the ?sb=1 overlay); it never rewrites the status-bar metas", () => {
  expect(js).toMatch(/nav\.standalone === true/);
  expect(js).toMatch(/classList\.add\("is-standalone"\)/);
  expect(js).not.toMatch(/setAttribute\("content"/);
  expect(js).not.toMatch(/createElement\("meta"\)/);
  expect(js).toMatch(/sb=1/);
  for (const k of ["standalone", "prefers-color-scheme", "app theme", "status-bar-style", "safe-area-top", "anti-blur", "innerHeight/screen.height"])
    expect(js).toContain(k);
});

it("the status-bar style is static black-translucent in the HTML and no solid cap remains", () => {
  expect(html).toMatch(/apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  expect(phone).not.toMatch(/height: 6px/);
  expect(phone).not.toMatch(/html\.is-standalone/);
});
