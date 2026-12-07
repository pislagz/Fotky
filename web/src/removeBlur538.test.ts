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
  expect(body).toMatch(/^\s*<div class="remove-blur" aria-hidden="true"><\/div>/);
  expect(body.indexOf("remove-blur")).toBeLessThan(body.indexOf('id="root"'));
  expect(body.match(/<div class="remove-blur"[^>]*><\/div>/)).not.toBeNull();
});

it("rule is standalone-only, fixed, 11px, click-through, clipped to text", () => {
  const m = css.match(/html\.is-standalone \.remove-blur \{([^}]*)\}/);
  expect(m).not.toBeNull();
  const rule = m![1];
  expect(rule).toMatch(/position: fixed;/);
  expect(rule).toMatch(/height: 11px;/);
  expect(rule).toMatch(/pointer-events: none;/);
  expect(rule).toMatch(/z-index: 2147483647;/);
  expect(rule).toMatch(/background-color: #fff;/);
  expect(rule).toMatch(/-webkit-background-clip: text;/);
  expect(rule).toMatch(/(^|\s)background-clip: text;/);
  expect(css.replace(/html\.is-standalone \.remove-blur \{[^}]*\}/, "")).not.toContain(".remove-blur");
});

const js = readFileSync(join(__dirname, "../public/early.js"), "utf8");
const phone = readFileSync(join(__dirname, "shell/phone27.css"), "utf8");

it("early.js is a no-op outside the installed app and switches the status bar by theme", () => {
  expect(js).toMatch(/if \(!standalone\) return;/);
  expect(js).toMatch(/navigator|nav\.standalone === true/);
  expect(js).toMatch(/dark \? "black" : "default"/);
  expect(js).toMatch(/dark \? "#000000" : "#ffffff"/);
  expect(js).not.toMatch(/black-translucent/);
});

it("the solid top cap only applies under html.is-standalone", () => {
  const caps = phone.match(/[^}]*::before\s*\{[^}]*height: 6px/g) ?? [];
  expect(caps.length).toBe(1);
  expect(caps[0]).toMatch(/html\.is-standalone \.shell--mobile \.mobile-library__top-bar/);
  expect(caps[0]).toMatch(/html\.is-standalone \.shell--mobile \.mobile-viewer__topbar::before/);
});
