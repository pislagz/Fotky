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

const admin = readFileSync(resolve(root, "src/admin/admin.css"), "utf8");
const hasBlur = (body: string) => /backdrop-filter:\s*(?!none)/.test(body);

// Selectors that make up the phone top area. Any rule that names one of them (or a
// descendant of it) must not carry a backdrop-filter, prefixed or not.
const TOP_AREA = [
  /top-tint/,
  /top-blur/,
  /mobile-library__top-bar/,
  /mobile-library__top-actions/,
  /mobile-library__title-block/,
  /mobile-library__glass-button(?!.*select-bar)/,
  /mobile-library__select-button/,
  /mobile-library__pill/,
  /mobile-library__back/,
  /mobile-screen__back/,
  /mobile-screen__header/,
  /large-title/,
  /admin-nav/,
  /mobile-viewer__topbar/,
  /mobile-viewer__icon-button/,
  /mobile-viewer__info/,
  /account-menu__trigger/,
];

describe("phone top area has no backdrop-filter, only a dark fade (#538)", () => {
  it("no rule for any phone top-area selector carries a backdrop-filter", () => {
    const offenders = blocks(css + phone + admin)
      .filter((b) => TOP_AREA.some((re) => re.test(b.selector)) && /backdrop-filter/.test(b.body))
      .map((b) => b.selector);
    expect(offenders).toEqual([]);
  });

  it("the blur layer, its hook usage and the bar-bg top layer are gone", () => {
    expect(css).not.toMatch(/\.top-blur|top-blur/);
    expect(css).not.toMatch(/\.mobile-library__top-bar-bg|\.mobile-viewer__bar-bg--top/);
    expect(css).not.toMatch(/\.large-title-bar__bg[^{]*\{[^}]*backdrop-filter/);
  });

  it("the fade layer is an absolute, text-free sibling below the bar, covering the header", () => {
    const tint = blocks(css).filter((b) => b.selector === ".top-tint").map((b) => b.body).join("\n");
    expect(tint).toMatch(/position: absolute/);
    expect(tint).toMatch(/z-index: 2/);
    expect(tint).toMatch(/pointer-events: none/);
    expect(tint).toMatch(/height: calc\(var\(--grid-top-h, \d+px\) \+ 28px\)/);
    expect(css).toMatch(/\.mobile-library__top-bar \{[^}]*z-index: 3/);
    expect(css).toMatch(/\.mobile-viewer__topbar \{\s*position: relative;\s*z-index: 2/);
  });

  it("the fade is a dark top-to-transparent gradient", () => {
    const grad = css.match(/\.mobile-library__top-tint,[^{]*\{([^}]*)\}/)?.[1] ?? "";
    expect(grad).toMatch(/linear-gradient\(\s*to bottom,\s*var\(--scrim-header\) 0%/);
    expect(grad).toMatch(/var\(--scrim-clear\) 100%/);
  });

  it("header buttons use a solid semi-opaque fill token, not glass", () => {
    const tokens = readFileSync(resolve(root, "src/shell/tokens.css"), "utf8");
    expect(tokens).toContain("--glass-button: rgba(242, 242, 247, 0.78)");
    expect(tokens).toContain("--glass-button: rgba(28, 28, 30, 0.72)");
    const glass = blocks(css).filter((b) => b.selector === ".mobile-library__glass-button").map((b) => b.body).join("");
    expect(glass).toMatch(/background: var\(--glass-button\)/);
    for (const sel of [".shell--mobile .mobile-library__back,\n.shell--mobile .mobile-screen__back", ".shell--mobile .mobile-viewer__topbar .mobile-viewer__icon-button"]) {
      const body = blocks(phone).find((b) => b.selector === sel)?.body ?? "";
      expect(body).toMatch(/background: var\(--glass-button\)/);
    }
  });

  it("header text carries no filter and at most a 2px shadow", () => {
    const block = blocks(css).find((b) => b.selector === ".mobile-library__title-block")?.body ?? "";
    expect(block).not.toMatch(/(?<!backdrop-)filter:/);
    expect(block).toMatch(/text-shadow: 0 1px 2px/);
  });

  it("no pseudo-element carries a backdrop-filter, in any stylesheet", () => {
    const offenders = [css, phone, admin].flatMap((sheet) =>
      blocks(sheet)
        .filter((b) => hasBlur(b.body) && /::(before|after)/.test(b.selector))
        .map((b) => b.selector),
    );
    expect(offenders).toEqual([]);
  });

  it("tab bar and select bar are untouched: their blur lives on real layers under their buttons", () => {
    expect(phone).toMatch(/\.tab-bar__bg \{[^}]*z-index: 0;[^}]*backdrop-filter/);
    expect(phone).toMatch(/\.mobile-library__select-bar-bg \{[^}]*z-index: 0;[^}]*backdrop-filter/);
    expect(phone).toMatch(/\.mobile-library__select-bar > :not\(\.mobile-library__select-bar-bg\) \{[^}]*z-index: 1/);
  });
});
