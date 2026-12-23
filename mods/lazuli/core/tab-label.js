// A center tab's label in the tab row (DESIGN F1): a tab nobody named shows its program's name, and an agent's tab
// follows the agent's live title when that tells something (not the terminal's address, the program's name or key, a
// path, or a user@host); a name the person gave stays. Pure: no herdr imports.
// Ported from Herdr's shipped `sheet-tabs` mod (`clean`, `label`), Herdr app 0.1.20, under the Apache License 2.0, and
// changed by lazuli: the caller's localized fallback instead of "Terminal", the program key compared without case on
// both sides, and a value of the wrong type read as absent.

const str = (v) => (typeof v === "string" ? v : "");

/** A window title without its leading status glyph (a spinner, a dot) and a leading "[ ! ] " or "[ . ] " marker,
 *  trimmed. A bracket or quote that opens the title stays. Not a string gives "". */
export function cleanTitle(s) {
  return str(s).replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
}

/** The label of `tab` ({name, named}) whose lead terminal is `lead` ({title, terminal, program: {name, key, agent}},
 *  or null). A named tab keeps its name; else the program's name, or `fallback` without one. When the program is an
 *  agent and the tab is unnamed or named after the program, the agent's cleaned title wins when it tells something:
 *  not empty, not the terminal's address, not the program's name, not its key (any case), no "@", not a path ("~/",
 *  "/", "C:\"). */
export function tabLabel(tab, lead, fallback) {
  const program = lead?.program;
  const prog = typeof program?.name === "string" && program.name ? program.name : null;
  const named = Boolean(tab?.named);
  const name = str(tab?.name);
  const base = named ? name : prog ?? str(fallback);
  if (!program?.agent) return base;
  const title = str(lead.title);
  const live = cleanTitle(title);
  // cleanTitle would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test(title.replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const key = str(program.key).toLowerCase();
  const telling = live !== "" && live !== lead.terminal && live !== prog && !path && !live.includes("@")
    && live.toLowerCase() !== key;
  return (!named || name === prog) && telling ? live : base;
}
