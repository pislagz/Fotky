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
  const m = css.match(/@media \(display-mode: standalone\) \{\s*\.remove-blur \{([^}]*)\}\s*\}/);
  expect(m).not.toBeNull();
  const rule = m![1];
  expect(rule).toMatch(/position: fixed;/);
  expect(rule).toMatch(/height: 11px;/);
  expect(rule).toMatch(/pointer-events: none;/);
  expect(rule).toMatch(/z-index: 2147483647;/);
  expect(rule).toMatch(/background-color: #fff;/);
  expect(rule).toMatch(/-webkit-background-clip: text;/);
  expect(rule).toMatch(/(^|\s)background-clip: text;/);
  expect(css.replace(/@media \(display-mode: standalone\) \{[\s\S]*?\}\s*\}/, "")).not.toContain(".remove-blur");
});
