// Opening the Usage screen (CONTRACTS "Views at contract level": opened by ⌥⌘5, the palette, Home's spend strip, the
// status bar chip and the sidebar pin). Opening it asks the spend scan and the limits collector for data at
// most a minute old; the screen itself has no timer and only draws what the stores hold.

import { showCenter } from "../../sys/bus.js";
import * as scan from "../../sys/scan.js";
import * as limits from "../../sys/limits.js";
import * as store from "../../sys/store.js";
import { probeHost, snapshotMode } from "../apps/snapshot.js";
import { usageOn } from "./model.js";

const FRESH_MS = 60000;

/** Reads spend and limits again unless a read younger than a minute is there (`force`: read now). Nothing while Agent
 *  Usage is off, nor on a herdr-relay device (it draws the Mac's saved values). */
export function refreshUsage(cx, { force = false } = {}) {
  probeHost(cx);
  if (snapshotMode() || !usageOn(store.settings())) return;
  const maxAgeMs = force ? 0 : FRESH_MS;
  scan.refreshUsage(cx, { maxAgeMs });
  limits.refresh(cx, { maxAgeMs });
}

/** Shows the Usage screen in the center and reads fresh data for it. */
export function openUsage(cx) {
  showCenter("usage");
  refreshUsage(cx);
}
