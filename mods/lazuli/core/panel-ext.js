// Side panel tabs that other mods declare in the layout (docs/CONTRACTS.md "Panel extensions"): a child of the
// `panel-body` stack whose block content carries `props.panel` = {icon, label, key?} gets a rail entry after the
// built-ins, a palette row, `lazuli.panel:<id>` and the panel memory, in stack order. lazuli never writes these nodes:
// whoever installs the other mod adds one to the installed layout, and lazuli reads it from layout() on render.
// `lazuli.panel:<id>` and the panel memory act on every child the live stack holds, declared or not.
// Pure: no herdr imports; the stack node comes in as an argument. Never throws for JSON-like input, changes nothing.

/** A declared child's id, and a declared icon name (a file of ui/icons without `.svg`). */
const ID = /^[a-z][a-z0-9-]*$/;
const ICON = /^[a-z0-9-]+$/;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const filled = (v) => typeof v === "string" && v !== "";
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// The children of a stack node, or [] for anything else.
const childrenOf = (bodyNode) => (isObj(bodyNode) && Array.isArray(bodyNode.children) ? bodyNode.children : []);

/** A declared label in `lang`: a non-empty string as it is; an object with a non-empty string `en` gives its `lang`
 *  entry when that is a non-empty string, else `en`. Null: not a valid label. */
function labelIn(label, lang) {
  if (filled(label)) return label;
  if (!isObj(label) || !filled(label.en)) return null;
  return typeof lang === "string" && own(label, lang) && filled(label[lang]) ? label[lang] : label.en;
}

/** The `id` of every child of the `panel-body` stack node that has a string id, in stack order; [] for anything else.
 *  The children `lazuli.panel:<id>` and the panel memory act on. */
export function panelChildIds(bodyNode) {
  return childrenOf(bodyNode)
    .filter((child) => isObj(child) && typeof child.id === "string")
    .map((child) => child.id);
}

/** The panel tabs other mods declare in the `panel-body` stack node, in stack order: {id, mod, icon, label, key} for
 *  every child whose id matches ^[a-z][a-z0-9-]*$, is not in `builtins` (the built-in child ids; not an array: none)
 *  and whose `content.props.panel` is valid: `icon` matches ^[a-z0-9-]+$, `label` is a non-empty string or an object
 *  with a non-empty string `en` (resolved to `label[lang]` when that is a non-empty string, else `en`). `key` is the
 *  declared key's display string, else null; `mod` is `content.mod` when a string, else null. Invalid or undeclared
 *  children are left out (they stay selectable by command). [] for a non-object `bodyNode`. */
export function panelExtensions(bodyNode, builtins, lang) {
  const skip = new Set(Array.isArray(builtins) ? builtins : []);
  const out = [];
  for (const child of childrenOf(bodyNode)) {
    if (!isObj(child) || typeof child.id !== "string" || !ID.test(child.id) || skip.has(child.id)) continue;
    const content = isObj(child.content) ? child.content : {};
    const panel = isObj(content.props) ? content.props.panel : undefined;
    if (!isObj(panel) || typeof panel.icon !== "string" || !ICON.test(panel.icon)) continue;
    const label = labelIn(panel.label, lang);
    if (label === null) continue;
    out.push({
      id: child.id,
      mod: typeof content.mod === "string" ? content.mod : null,
      icon: panel.icon,
      label,
      key: typeof panel.key === "string" ? panel.key : null,
    });
  }
  return out;
}

/** Whether `arg` (a `lazuli.panel:<arg>` argument) names a child: a non-empty string that `ids` (an array, e.g.
 *  panelChildIds of the live stack) contains. */
export function isPanelChild(arg, ids) {
  return filled(arg) && Array.isArray(ids) && ids.includes(arg);
}
