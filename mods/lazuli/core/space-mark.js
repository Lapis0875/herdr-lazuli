// A space's mark (DESIGN F5): its color, the tile's strong fill for that color, the ink on the tile, its glyph (the
// icon the person chose, else the emoji its name starts with, else its first letter), the name shown beside it and
// where a search's matched positions fall in that name; and the plan that gives a new space the least used color and
// forgets the marks of spaces that are gone. Colors live in Herdr's shared `space.colors` map, icons in lazuli's
// `lazuli.space.icons`, both {[spaceId]: value}.
// Pure: no herdr imports.
// Ported from Herdr's shipped `sheet-side` mod (`spaces.js`: PALETTE, STRONG, luminance, the letter mark's ink, EMOJI,
// and the color assignment and cleanup of `rows`), Herdr app 0.1.20, under the Apache License 2.0, and changed by
// lazuli: a chosen icon from lazuli's catalog comes before the emoji and the letter, the tile always takes the strong
// fill, the name loses its emoji only when the emoji is the glyph, the marks of a space that is gone are forgotten per
// machine once that machine's layout is ready, and a value lazuli does not know passes through untouched.

import { luminance } from "./ink.js";

/** The colors a space can take, in Herdr's palette order: auto-assignment breaks ties toward the earlier one. */
export const SPACE_COLORS = Object.freeze(["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"]);

/** The color of a space without one. */
export const DEFAULT_SPACE_COLOR = SPACE_COLORS[0];

/** One strong fill per color, for light and dark themes alike (theme colors can be too pale under a glyph). */
export const STRONG = Object.freeze({
  ansi6: "#1b8a7e", ansi3: "#c8653a", ansi4: "#3f74d9", ansi5: "#7461e0", ansi2: "#2f8f55", ansi1: "#c24f84",
});

/** The icons a space can take (DESIGN F5), six rows of six in the picker's order; each is ui/icons/<name>.svg. */
export const SPACE_ICONS = Object.freeze([
  "folder", "house", "star", "heart", "zap", "sparkles",
  "code", "terminal", "git-branch", "bug", "package", "database",
  "server", "cloud", "globe", "cpu", "shield-check", "lock",
  "briefcase", "inbox", "ticket", "chart-column", "users", "book-open",
  "palette", "image", "music", "gamepad-2", "rocket", "flask-conical",
  "bot", "brain", "wrench", "workflow", "map", "coffee",
]);

const HEX = /^#[0-9a-f]{6}$/i;
const WHITE = "#ffffff";
const DARK = "#1b1b1b";
const STRONG_FILLS = new Set(Object.values(STRONG));
const ICONS = new Set(SPACE_ICONS);

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// The whole leading emoji (Herdr's rule). Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner means only part of a glyph matched.
const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;

/** The tile fill of a color: a color of SPACE_COLORS gives its STRONG fill, a "#rrggbb" (set by Herdr's own picker)
 *  is used as it is, anything else gives the default color's fill. */
export function markFill(color) {
  if (typeof color !== "string") return STRONG[DEFAULT_SPACE_COLOR];
  if (own(STRONG, color)) return STRONG[color];
  return HEX.test(color) ? color : STRONG[DEFAULT_SPACE_COLOR];
}

/** The glyph's ink on a fill: white on the strong fills; on any other "#rrggbb", near-black when its luminance is over
 *  0.18, else white. */
export function markInk(fill) {
  if (typeof fill !== "string" || !HEX.test(fill) || STRONG_FILLS.has(fill.toLowerCase())) return WHITE;
  return luminance(fill) > 0.18 ? DARK : WHITE;
}

/** The emoji a name starts with, whole (a keycap, a flag, a ZWJ sequence, a skin tone), or null: none, or not a
 *  string. */
export function leadingEmoji(name) {
  if (typeof name !== "string") return null;
  return EMOJI.exec(name)?.[0] ?? null;
}

/** What a space's tile shows: its icon when it is one of SPACE_ICONS (an unknown icon is ignored), else the emoji its
 *  name starts with, else the first code point of its name (leading blanks skipped) in upper case, "?" without one. */
export function markGlyph(name, icon) {
  if (typeof icon === "string" && ICONS.has(icon)) return { kind: "icon", icon };
  const emoji = leadingEmoji(name);
  if (emoji) return { kind: "emoji", text: emoji };
  const rest = typeof name === "string" ? name.trimStart() : "";
  return { kind: "letter", text: rest ? String.fromCodePoint(rest.codePointAt(0)).toUpperCase() : "?" };
}

// The name beside a glyph: without its emoji (and the blanks after it) only when that emoji is the glyph. Never
// empty: an emoji-only name keeps its emoji, a blank name gives "?".
function labelOf(name, glyph) {
  const text = typeof name === "string" ? name : "";
  const rest = glyph.kind === "emoji" ? text.slice(glyph.text.length).trimStart() : text;
  return rest.trim() ? rest : text.trim() ? text : "?";
}

/** The name shown beside a space's tile: the name without its leading emoji when that emoji is the glyph (DESIGN
 *  F5), else the whole name. Never empty: an emoji-only name stays whole, an empty or blank name gives "?". */
export function markLabel(name, icon) {
  return labelOf(name, markGlyph(name, icon));
}

/** A search's matched positions in `title` (UTF-16 indices, as String#indexOf and core/fuzzy.js give them) moved onto
 *  `label`, the name shown beside the mark (markLabel). When `label` is the end of `title` and shorter, each position
 *  moves back by the UTF-16 length cut from the front and positions in the cut part are dropped; otherwise (the same
 *  text, not its end, or either not a string) they are returned as they are. Always a new array; `positions` that is
 *  not an array gives []. */
export function labelPositions(title, label, positions) {
  if (!Array.isArray(positions)) return [];
  if (typeof title !== "string" || typeof label !== "string" || label === title || !title.endsWith(label)) {
    return [...positions];
  }
  const cut = title.length - label.length;
  return positions.map((p) => p - cut).filter((p) => p >= 0);
}

/** A space's ({id, name}) whole mark from the color and icon maps (not an object reads as {}): {fill, ink, glyph,
 *  label}. */
export function markOf(space, colors, icons) {
  const id = typeof space?.id === "string" ? space.id : null;
  const name = typeof space?.name === "string" ? space.name : "";
  const color = id !== null && isMap(colors) && own(colors, id) ? colors[id] : undefined;
  const icon = id !== null && isMap(icons) && own(icons, id) ? icons[id] : undefined;
  const fill = markFill(color);
  const glyph = markGlyph(name, icon);
  return { fill, ink: markInk(fill), glyph, label: labelOf(name, glyph) };
}

/** The machine a space id lives on: the part before the first "/" of a remote id ("machine/sp…"), null for this
 *  computer's ids ("sp…"), an empty prefix, an empty string or not a string. */
export function machineOfSpaceId(id) {
  if (typeof id !== "string") return null;
  const at = id.indexOf("/");
  return at > 0 ? id.slice(0, at) : null;
}

/** The color and icon maps after one pass (DESIGN F5), as new objects; the inputs are not changed and a map that is
 *  not an object reads as {}. `spaces` [{id, name}] are the spaces now; `ready(machine)` (null: this computer) says
 *  whether that machine's layout has loaded.
 *  Cleanup: while `spaces` holds at least one id, an id in either map that is not a space now is removed, whatever
 *  its value, but only when ready(machineOfSpaceId(id)) is true (a space can be on a machine still loading).
 *  Colors: each space without a color (a missing or empty value), except one named "~", gets the color of
 *  SPACE_COLORS used least in the map, the earlier one on a tie; values that are not SPACE_COLORS (a "#rrggbb", a
 *  value lazuli does not know) are kept and not counted. Icons are never assigned; unknown icon names are kept.
 *  Running it again on its output changes nothing. Returns {colors, icons, colorsChanged, iconsChanged}. */
export function planMarks(input) {
  const list = Array.isArray(input?.spaces) ? input.spaces : [];
  const ready = typeof input?.ready === "function" ? input.ready : () => false;
  const colors = isMap(input?.colors) ? { ...input.colors } : {};
  const icons = isMap(input?.icons) ? { ...input.icons } : {};
  const spaces = list.filter((s) => typeof s?.id === "string" && s.id !== "");
  const ids = new Set(spaces.map((s) => s.id));
  let colorsChanged = false;
  let iconsChanged = false;

  if (ids.size) {
    const loaded = new Map();
    const gone = (id) => {
      if (ids.has(id)) return false;
      const machine = machineOfSpaceId(id);
      if (!loaded.has(machine)) loaded.set(machine, ready(machine) === true);
      return loaded.get(machine);
    };
    for (const id of Object.keys(colors)) if (gone(id)) { delete colors[id]; colorsChanged = true; }
    for (const id of Object.keys(icons)) if (gone(id)) { delete icons[id]; iconsChanged = true; }
  }

  const counts = new Map(SPACE_COLORS.map((c) => [c, 0]));
  for (const c of Object.values(colors)) if (counts.has(c)) counts.set(c, counts.get(c) + 1);
  for (const s of spaces) {
    if (s.name === "~" || (own(colors, s.id) && colors[s.id])) continue;
    let pick = DEFAULT_SPACE_COLOR;
    for (const [c, n] of counts) if (n < counts.get(pick)) pick = c;
    colors[s.id] = pick;
    counts.set(pick, counts.get(pick) + 1);
    colorsChanged = true;
  }

  return { colors, icons, colorsChanged, iconsChanged };
}
