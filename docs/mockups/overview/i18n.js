// Language for the overview pictures: t() reads the scenario's own words (catalog.{en,ko}.js) and otherwise
// lazuli's real catalogs, imported from the mod, so every UI string is the one the app shows.

import { catalogs } from "../../../mods/lazuli/core/catalog/index.js";
import en from "./catalog.en.js";
import ko from "./catalog.ko.js";

const SCENARIO = { en, ko };

let lang = "en";

/** Keys asked for that neither table has; main.js reports them to build.py. */
export const missing = new Set();

export function setLang(value) {
  lang = value === "ko" ? "ko" : "en";
  document.documentElement.lang = lang;
}

/** The text for `key` in the shown language with `{name}` placeholders filled. A missing key shows as ⟦key⟧. */
export function t(key, vars = {}) {
  const s = SCENARIO[lang][key] ?? catalogs[lang][key];
  if (s === undefined) {
    missing.add(key);
    return `⟦${key}⟧`;
  }
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
