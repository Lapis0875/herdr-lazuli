// Ink on a terminal program's own background (DESIGN F3): a color's relative luminance, black or white text whichever
// reads better on it, a blend of two colors, and the four inks a pane header draws with when its program (btop, vim)
// paints its own background. Pure: no herdr imports.
// Ported from Herdr's shipped `sheet-tabs` mod (`inkOn`, `mix`) and `sheet-pane` mod (`programInk`), Herdr app 0.1.20,
// under the Apache License 2.0, and changed by lazuli: one luminance for both (core/space-mark.js uses it too), a
// color that is not "#rrggbb" reads as black instead of giving NaN, the blend weight is clamped to 0..1, and
// programInk returns lazuli's four ink names instead of a whole theme.

const HEX = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i;
const BLACK = "#000000";
const WHITE = "#ffffff";

/** The red, green and blue channels (0..255) of "#rrggbb", any case; a trailing alpha pair ("#rrggbbaa") is ignored.
 *  Anything else reads as black. */
function channels(hex) {
  const m = typeof hex === "string" ? HEX.exec(hex) : null;
  if (!m) return [0, 0, 0];
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
}

const linear = (c) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

const byte = (c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0");

/** The WCAG relative luminance of "#rrggbb": 0 for black to 1 for white. A value that is not "#rrggbb" reads as
 *  black (0). */
export function luminance(hex) {
  const [r, g, b] = channels(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** "#000000" or "#ffffff", whichever has the higher contrast ratio on `hex`; black on a tie. */
export function inkOn(hex) {
  const light = luminance(hex);
  return (light + 0.05) / 0.05 >= 1.05 / (light + 0.05) ? BLACK : WHITE;
}

/** `bg` moved toward `fg` by `weight` (0 gives `bg`, 1 gives `fg`; clamped to that range, not a number counts as 0),
 *  each channel rounded, as lowercase "#rrggbb". */
export function mix(bg, fg, weight) {
  const w = Number.isFinite(weight) ? Math.min(1, Math.max(0, weight)) : 0;
  const to = channels(fg);
  return "#" + channels(bg).map((c, i) => byte(c + (to[i] - c) * w)).join("");
}

/** The inks a pane header draws with on a program's background `bg` (DESIGN F3): primary and secondary (name, path,
 *  status) are inkOn(bg); tertiary (controls at rest) is 78% of the way from `bg` to that ink; hover (a control's
 *  hover fill) is 12% of the way. */
export function programInk(bg) {
  const ink = inkOn(bg);
  return { primary: ink, secondary: ink, tertiary: mix(bg, ink, 0.78), hover: mix(bg, ink, 0.12) };
}
