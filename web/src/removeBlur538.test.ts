import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// #538: CSS-only strip that stops the iOS 27 standalone status-bar blur. Static markup outside
// React so it exists before JS and is never unmounted. The CSS lives in the linked early.css
// because the CSP is style-src 'self'.
const html = readFileSync(join(__dirname, "../index.html"), "utf8");
const css = readFileSync(join(__dirname, "../public/early.css"), "utf8");

it("no strip / anti-blur element remains: the bar is the OS's, above the page", () => {
  expect(html).not.toMatch(/remove-blur|status-strip/);
  expect(css).not.toMatch(/remove-blur|status-strip|background-clip/);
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
  for (const k of ["standalone", "prefers-color-scheme", "status-bar-style", "theme-color metas", "color-scheme meta", "html bg", "safe-area-top", "innerHeight/screen.height"])
    expect(js).toContain(k);
});

it("status bar is static `default` with a light/dark theme-color pair, color-scheme and manifest agree", () => {
  expect(html).toMatch(/apple-mobile-web-app-status-bar-style" content="default"/);
  expect(html).toMatch(/theme-color" content="#ffffff" media="\(prefers-color-scheme: light\)"/);
  expect(html).toMatch(/theme-color" content="#000000" media="\(prefers-color-scheme: dark\)"/);
  expect(html).toMatch(/name="color-scheme" content="light dark"/);
  expect(phone).not.toMatch(/html\.is-standalone/);
});
