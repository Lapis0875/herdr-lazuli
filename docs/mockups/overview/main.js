// screen.html?lang=en|ko&theme=dark|light draws the overview. Once the fonts are in, the page writes what it drew
// without on <body data-check> (missing keys, missing symbols, lines wider than their box, an unloaded UI font, a
// missing code font); build.py reads it with Chrome's --dump-dom and fails on anything there.

import { setLang, missing } from "./i18n.js";
import { injectSprite } from "./icons.js";
import { screen } from "./render.js";

const q = new URLSearchParams(location.search);
setLang(q.get("lang"));
document.body.innerHTML = screen();
injectSprite();

/** Whether a font family is installed: a local font is not in document.fonts, so text set in it with two fallbacks
 *  of different widths measures the same only when the family itself draws it. */
function installed(family) {
  const width = (fallback) => {
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:14px "${family}", ${fallback}`;
    probe.textContent = "mmmmmmmmmmlli 가나다라 0O_|";
    document.body.append(probe);
    const w = probe.getBoundingClientRect().width;
    probe.remove();
    return w;
  };
  return width("monospace") === width("serif");
}

/** The terminal's columns (render.js WRAP, the 7 px cursor) are laid out for the first font of the code font chain
 *  (tokens.js MONO_FONT_FALLBACK, tokens.css --font-mono), the one the pictures are drawn with; a fallback has other
 *  cell widths and would change the picture. */
function codeFont() {
  const first = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").match(/"([^"]+)"/)?.[1];
  if (!first) return ["--font-mono names no font (tokens.css)"];
  return installed(first) ? [] : [`code font "${first}" is not installed: install it (the first of tokens.js MONO_FONT_FALLBACK, which the pictures use), or the terminal falls back to another font`];
}

document.fonts.ready.then(() => {
  const symbols = new Set([...document.querySelectorAll("symbol")].map((s) => s.id));
  const icons = new Set([...document.querySelectorAll("use")].map((u) => u.getAttribute("href").slice(1)).filter((id) => !symbols.has(id)));
  const wide = [...document.querySelectorAll(".tl, .t-box, [data-fit]")].filter((el) => el.scrollWidth > el.clientWidth + 1);
  const fonts = ["400 13px Pretendard", "500 13px Pretendard", "600 13px Pretendard"].filter((f) => !document.fonts.check(f)).concat(codeFont());
  document.body.dataset.check = JSON.stringify({
    "missing key": [...missing],
    "missing icon": [...icons],
    "wider than its box": wide.map((el) => el.textContent.trim().slice(0, 60)),
    "font missing": fonts,
  });
});
