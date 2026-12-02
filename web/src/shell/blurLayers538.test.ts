import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// #538: a blur or scrim must be a layer BEHIND header text and buttons. jsdom
// does no layout or painting, so the rules are pinned in the CSS source.
const root = process.cwd();
const css = readFileSync(resolve(root, "src/shell/shell.css"), "utf8");
const phone = readFileSync(resolve(root, "src/shell/phone27.css"), "utf8");

function blocks(source: string) {
  return [...source.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));
}

describe("header blur sits under the content (#538)", () => {
  it("no phone header or viewer bar container carries a backdrop-filter", () => {
    const blurred = blocks(css + phone).filter(
      (b) =>
        /(?<!-)backdrop-filter: (?!none)/.test(b.body) &&
        /(^|,|\s)\.(mobile-library__top-bar|mobile-viewer__topbar|mobile-viewer__bottombar)(\s*(,|$))/.test(
          b.selector.replace(/\.shell--mobile\s+/g, ""),
        ),
    );
    expect(blurred.map((b) => b.selector)).toEqual([]);
  });

  it("the scrim and bar material live on dedicated layers", () => {
    expect(css).toMatch(/\.mobile-library__top-bar-bg,[^{]*\{[^}]*position: absolute;[^}]*z-index: 0/);
    expect(css).toMatch(/\.mobile-viewer__bar-bg \{[^}]*z-index: 0;[^}]*backdrop-filter/);
    expect(css).not.toMatch(/\.mobile-library__top-bar\[data-scrim="true"\]::(before|after)/);
  });

  it("header content is stacked above its layer, which takes no pointer events", () => {
    expect(css).toMatch(/\.mobile-library__top-bar > :not\(\.mobile-library__top-bar-bg\) \{[^}]*z-index: 1/);
    expect(css).toMatch(/\.mobile-viewer__topbar > :not\(\.mobile-viewer__bar-bg\)[^{]*\{[^}]*z-index: 1/);
    expect(css).toMatch(/\.mobile-viewer__bar-bg \{[^}]*pointer-events: none/);
  });

  it("the Library header layer really blurs, masked, and reaches below the header", () => {
    // Reproduces pp's iPhone report: a gradient-only layer (no blur) or one that
    // ends at the header's bottom edge leaves the title on raw photos.
    const layer = blocks(css).filter((b) => /^\.mobile-library__top-bar-bg$/.test(b.selector));
    const body = layer.map((b) => b.body).join("\n");
    expect(body).toMatch(/(?<!-)backdrop-filter: var\(--blur-(medium|material|bar)\)/);
    expect(body).toMatch(/(?<!-)mask-image: linear-gradient\(to bottom,[^;]*transparent 100%\)/);
    expect(body).toMatch(/bottom: -\d+px/);
  });

  it("no pseudo-element carries a backdrop-filter, in any stylesheet", () => {
    const sheets = [css, phone, readFileSync(resolve(root, "src/admin/admin.css"), "utf8")];
    const offenders = sheets.flatMap((sheet) =>
      blocks(sheet)
        .filter((b) => /(?<!-)backdrop-filter: (?!none)/.test(b.body) && /::(before|after)/.test(b.selector))
        .map((b) => b.selector),
    );
    expect(offenders).toEqual([]);
  });

  it("large-title bar: blur is a real layer under the title, not on the bar", () => {
    const bar = blocks(phone).filter((b) => /\.large-title-bar(\s*,|$)/.test(b.selector));
    expect(bar.length).toBeGreaterThan(0);
    for (const b of bar) expect(b.body).not.toMatch(/(?<!-)backdrop-filter: (?!none)/);
    expect(phone).toMatch(/\.large-title-bar__bg \{[^}]*z-index: 0;[^}]*pointer-events: none;[^}]*backdrop-filter: blur\(12px\)/);
    expect(phone).toMatch(/\.large-title-bar__title \{[^}]*position: relative;[^}]*z-index: 1/);
    expect(phone).not.toMatch(/large-title-bar::(before|after)/);
  });

  it("tab bar and select bar blur live on real layers under their buttons", () => {
    expect(phone).toMatch(/\.tab-bar__bg \{[^}]*z-index: 0;[^}]*backdrop-filter/);
    expect(phone).toMatch(/\.mobile-library__select-bar-bg \{[^}]*z-index: 0;[^}]*backdrop-filter/);
    expect(phone).toMatch(/\.mobile-library__select-bar > :not\(\.mobile-library__select-bar-bg\) \{[^}]*z-index: 1/);
  });
});
