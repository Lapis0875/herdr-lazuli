// The brand row at the top of the sidebar (mockup A): the lazuli logo and name, then search (the palette, ⇧⌘P) and
// the sidebar fold. The block is a window-drag area under the macOS traffic lights, so the row leaves them 76 pt and
// sits level with them; the buttons keep their presses (ui/kit.js stops the drag). Folded to the rail, only the fold
// button stays (none on macOS, where the traffic lights fill the row and the sidebar's own unfold button shows).

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { props, settings, window as appWindow } from "herdr";
import { t } from "../core/i18n.js";
import { tokens } from "../ui/tokens.js";
import { ViewRoot, Logo, IconButton } from "../ui/kit.js";
import { sidebarNarrow, togglePalette, toggleSidebar } from "./shell/actions.js";

// macOS draws the traffic lights in screen points at `"traffic_lights": [12, 16]` (layouts/lazuli.json) and Herdr's
// zoom leaves them alone, while this row's px follow the zoom (H/AGENTS.md, settings.json). The row's left inset and
// middle are set in screen points and divided by the zoom, so it stays clear of the buttons at any zoom.
const LIGHTS_CLEAR = 76; // the third button ends at 65 pt, then 11 pt of air
const LIGHTS_MIDDLE = 24; // the buttons' 16 pt tall frames start 16 pt down
const ROW_HEIGHT = 46; // the brand block, px (layouts/lazuli.json)

/** Herdr's zoom (settings.json `zoom`, 0.5 to 3). */
function zoom() {
  const z = settings().zoom;
  return typeof z === "number" && z > 0 ? z : 1;
}

export default class Brand {
  constructor(name) {
    this.name = name;
  }

  init(p, _cx) {
    this.props = props() ?? p ?? {};
    this.preview = this.props.preview === true;
  }

  render(_cx) {
    const k = tokens();
    const narrow = sidebarNarrow();
    const w = appWindow();
    const lights = w?.platform === "macos" && !w?.fullscreen;
    const fold = IconButton("brand-fold", "sidebar", narrow ? t("shell.brand.unfold") : t("shell.brand.fold"), { onClick: () => !this.preview && toggleSidebar() });
    const root = ViewRoot("lz-brand", { bg: k.bg.chrome }).flex_row().items_center();
    if (narrow) return root.justify_center().when(!lights, (e) => e.child(fold));
    const z = zoom();
    // Moves the row's middle onto the buttons' middle, never so far that the controls leave the block.
    const room = ROW_HEIGHT - k.control.md;
    const shift = lights ? Math.round(Math.max(-room, Math.min(room, (2 * LIGHTS_MIDDLE) / z - ROW_HEIGHT))) : 0;
    return root
      .pl(lights ? Math.ceil(LIGHTS_CLEAR / z) : 14)
      .when(shift > 0, (e) => e.pt(shift))
      .when(shift < 0, (e) => e.pb(-shift))
      .pr(10)
      .gap(4)
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(8)
          .items_center()
          .child(Logo({ size: 20 }))
          .child(div().truncate().font_weight(k.weight.semibold).text_color(k.text.primary).child(t("shell.brand.name"))),
      )
      .child(IconButton("brand-search", "search", t("shell.brand.search"), { tooltip: `${t("shell.brand.search")}  ⇧⌘P`, onClick: () => !this.preview && togglePalette() }))
      .child(fold);
  }
}
