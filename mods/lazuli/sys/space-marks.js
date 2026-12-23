// Each space's mark (DESIGN F5): its color in Herdr's shared `space.colors` map (so a switch to Herdr's own
// layouts keeps it), its icon in lazuli's `lazuli.space.icons`, both {[spaceId]: value}. The rules live in
// core/space-mark.js; this module reads and writes the two maps, gives new spaces a color and forgets the marks of
// spaces that are gone (ensure, from the sidebar's render), and opens the picker (views/space-mark.js) from a space's
// menu or the `space-mark` command. Nothing here writes while `herdr-app check` runs.
// setColor and the cleanup in ensure follow Herdr's shipped `sheet-side` mod (`menus.js` chooseColor, `spaces.js`
// rows), Herdr app 0.1.20, under the Apache License 2.0, changed by lazuli: icons beside colors, only lazuli's six
// colors written, and the cleanup waits for the machine of each id to be ready.

import { checking, machines, openOverlay, setShared, shared, spaces } from "herdr";
import { HERDR_KEY, KEY, MOD } from "./state.js";
import { SPACE_COLORS, SPACE_ICONS, markOf as markOfMaps, planMarks } from "../core/space-mark.js";

const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const mapOf = (key) => {
  const v = shared(key);
  return isMap(v) ? v : {};
};
const known = (spaceId) => typeof spaceId === "string" && spaceId !== "" && (spaces() ?? []).some((s) => s.id === spaceId);

/** The picker overlay's size in px (views/space-mark.js draws within it). */
export const PICKER = Object.freeze({ width: 256, height: 392 });

/** Each space's color, {[spaceId]: "ansi1".."ansi6" | "#rrggbb" | …}; {} when the shared value is not an object. */
export function colors() {
  return mapOf(HERDR_KEY.spaceColors);
}

/** Each space's chosen icon, {[spaceId]: iconName}; {} when the shared value is not an object. */
export function icons() {
  return mapOf(KEY.spaceIcons);
}

/** A space's ({id, name}) mark from the maps now: {fill, ink, glyph, label} (core markOf). Reads only: safe in render. */
export function markOf(space) {
  return markOfMaps(space, colors(), icons());
}

/** Gives a space one of SPACE_COLORS. False (nothing written) for another value, a space not in spaces(), or under
 *  `herdr-app check`; true once the map holds it. Other spaces' values, unknown ones included, are kept. */
export function setColor(spaceId, token) {
  if (checking() || !SPACE_COLORS.includes(token) || !known(spaceId)) return false;
  const map = colors();
  if (map[spaceId] !== token) setShared(HERDR_KEY.spaceColors, { ...map, [spaceId]: token });
  return true;
}

/** Gives a space one of SPACE_ICONS, or none (null: its key is removed, so the mark shows the name's leading emoji or
 *  first letter). False (nothing written) for another value, a space not in spaces(), or under `herdr-app check`. */
export function setIcon(spaceId, icon) {
  if (checking() || (icon !== null && !SPACE_ICONS.includes(icon)) || !known(spaceId)) return false;
  const map = icons();
  if (icon === null) {
    if (own(map, spaceId)) {
      const next = { ...map };
      delete next[spaceId];
      setShared(KEY.spaceIcons, next);
    }
    return true;
  }
  if (map[spaceId] !== icon) setShared(KEY.spaceIcons, { ...map, [spaceId]: icon });
  return true;
}

/** One pass of core planMarks over spaces() now: a new space gets the least used color, and the marks of a space that
 *  is gone are dropped once its machine's layout is ready (null: this computer; a machine missing from machines() is
 *  not ready). Writes only a map that changed, so calling it on every render settles. Nothing under `herdr-app check`. */
export function ensure() {
  if (checking()) return;
  const slots = new Map((machines() ?? []).map((m) => [m.name ?? null, m.layout]));
  const plan = planMarks({
    spaces: (spaces() ?? []).map((s) => ({ id: s.id, name: s.name })),
    colors: colors(),
    icons: icons(),
    ready: (machine) => slots.get(machine) === "ready",
  });
  if (plan.colorsChanged) setShared(HERDR_KEY.spaceColors, plan.colors);
  if (plan.iconsChanged) setShared(KEY.spaceIcons, plan.icons);
}

/** Opens the color and icon picker for a space: a popup at the pointer (a space's menu), or with `dialog` a centered
 *  dialog (the `space-mark` command). Returns the overlay id, or null when the space is not in spaces(). */
export function openPicker(spaceId, { dialog = false } = {}) {
  if (!known(spaceId)) return null;
  return openOverlay({ mod: MOD, kind: dialog ? "dialog" : "popup", frame: "none", ...PICKER, props: { view: "space-mark", space: spaceId } });
}
