#!/usr/bin/env python3
"""Build the README overview pictures: the whole lazuli window, Lapis dark, made-up content, English and Korean.

1. Writes tokens.css from the shipped theme files and the kit's scales, under the names `tokens()` uses
   (mods/lazuli/ui/tokens.js): `--bg-card` is `k.bg.card`, `--ansi-4` is `k.ansi[4]`, and so on.
   Sources: themes/lazuli-{light,dark}.json (colors) and mods/lazuli/ui/tokens.js (sizes, fonts).
2. Writes icons.js, an SVG sprite of mods/lazuli/ui/icons/*.svg (the kit's Lucide set, with the Files panel's kind
   icons and the space marks' icons), the joined tab's two feet (mods/lazuli/ui/tab-foot-{left,right}.svg) and the
   agent marks of ../shared/icons.js.
3. Checks the text and the glyphs. catalog.en.js and catalog.ko.js (the made-up scenario's words) have the same keys;
   every key the screen uses is in them or in lazuli's catalogs (mods/lazuli/core/catalog/, which the page reads
   directly) in both languages; every icon it names, and every glyph core/file-icons.js can return, is in the sprite.
   Then headless Chrome loads each language once and the page reports what it drew without: a missing key, a missing
   symbol, a line wider than its box, Pretendard not loaded, or the code font the terminal is laid out for (the first
   of tokens.js MONO_FONT_FALLBACK) not installed.
4. Serves the repository root on 127.0.0.1 and screenshots the screen with headless Google Chrome at 1440x900,
   device scale 2 (2880x1800 px): shots/overview-<lang>-dark.png. A picture over 1 MB is re-encoded by ffmpeg
   when it is installed (same pixels, a smaller file); without ffmpeg it is kept as Chrome wrote it.

The page reads lazuli's own modules, so the pictures follow the mod: the catalogs for every UI string,
core/file-icons.js for the Files panel's glyphs and tones, and core/space-mark.js for the space tiles. README.md shows
overview-en-dark.png and README.ko.md overview-ko-dark.png.

Usage: python3 docs/mockups/overview/build.py [--check-only] [--serve]
  --check-only  steps 1-3, no pictures        --serve  steps 1-2 and 3's static checks, then serve and print the page
                                              URLs until Ctrl-C
Standard library only. Chrome: /Applications/Google Chrome.app (override with CHROME=/path/to/binary);
ffmpeg from PATH (override with FFMPEG=/path/to/binary).
"""
import functools
import html
import http.server
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import threading
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]  # the repository
THEMES = ROOT / "themes"
TOKENS_JS = ROOT / "mods/lazuli/ui/tokens.js"
KIT_ICONS = ROOT / "mods/lazuli/ui/icons"
TAB_FEET = [ROOT / f"mods/lazuli/ui/tab-foot-{side}.svg" for side in ("left", "right")]
MOD_CATALOG = ROOT / "mods/lazuli/core/catalog"
FILE_ICONS = ROOT / "mods/lazuli/core/file-icons.js"
SHARED_SPRITE = HERE.parent / "shared/icons.js"
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
FFMPEG = os.environ.get("FFMPEG") or shutil.which("ffmpeg")

LANGS = ["en", "ko"]
MODE = "dark"
WIDTH, HEIGHT, SCALE = 1440, 900, 2
MAX_BYTES = 1_000_000
SOURCES = ("render.js", "scene.js", "main.js")


# ---------- 1. tokens.css ----------

def frozen(name):
    """`export const NAME = Object.freeze({ a: 1, b: 2 });` in tokens.js as a dict."""
    m = re.search(r"export const %s = Object\.freeze\(\{([^}]*)\}\);" % name, TOKENS_JS.read_text())
    if not m:
        sys.exit(f"tokens.js: {name} not found")
    return {k: int(v) for k, v in re.findall(r"(\w+):\s*(\d+)", m.group(1))}


def chain(name):
    """`export const NAME = Object.freeze(["A", "B"]);` in tokens.js as a list."""
    m = re.search(r"export const %s = Object\.freeze\(\[([^\]]*)\]\);" % name, TOKENS_JS.read_text())
    if not m:
        sys.exit(f"tokens.js: {name} not found")
    return re.findall(r'"([^"]+)"', m.group(1))


def alpha(hex6, a):
    """tokens.js withAlpha(): #rrggbb plus a two-digit alpha."""
    return f"{hex6}{round(a * 255):02x}"


def theme_vars(path):
    """The colors of one theme file under the kit's names (tokens.js buildTokens)."""
    doc = json.loads(path.read_text())
    c = dict(doc.get("colors", {}))
    c["background"], c["foreground"], c["selection"] = doc["background"], doc["foreground"], doc["selection"]
    for i, v in enumerate(doc["ansi"]):
        c[f"ansi{i}"] = v
    out = [
        ("bg-app", c["canvas"], "k.bg.app = canvas"),
        ("bg-chrome", c["chrome"], "k.bg.chrome"),
        ("bg-card", c["background"], "k.bg.card = background"),
        ("bg-surface", c["surface"], "k.bg.surface"),
        ("bg-raised", c["raised"], "k.bg.raised"),
        ("bg-popover", c["popover"], "k.bg.popover"),
        ("bg-hover", c["hover"], "k.bg.hover"),
        ("bg-selected", c["selected"], "k.bg.selected"),
        ("line-soft", c["border"], "k.line.soft = border"),
        ("line-strong", c["input"], "k.line.strong = input"),
        ("text-primary", c["foreground"], "k.text.primary = foreground"),
        ("text-secondary", c["muted"], "k.text.secondary = muted"),
        ("text-tertiary", c["dim"], "k.text.tertiary = dim"),
        ("text-on-accent", c["accent_foreground"], "k.text.onAccent"),
        ("selection", c["selection"], "k.selection"),
        ("accent", c["accent"], "k.accent"),
        ("accent2", c["ansi3"], "k.accent2 = ansi3"),
        ("button-bg", c["solid"], "k.button.bg = solid"),
        ("button-text", c["solid_foreground"], "k.button.text"),
        ("state-working", c["working"], "k.state.working"),
        ("state-blocked", c["blocked"], "k.state.blocked"),
        ("state-done", c["done"], "k.state.done"),
        ("state-idle", c["idle"], "k.state.idle"),
        ("state-unknown", c["unknown"], "k.state.unknown"),
        ("state-success", c["done"], "k.state.success = done"),
        ("state-warning", c["blocked"], "k.state.warning = blocked"),
        ("state-error", c["ansi1"], "k.state.error = ansi1"),
        ("state-info", c["accent"], "k.state.info = accent"),
        ("diff-add", c["ansi2"], "k.diff.add = ansi2"),
        ("diff-remove", c["ansi1"], "k.diff.remove = ansi1"),
        ("diff-add-bg", alpha(c["ansi2"], 0.12), "k.diff.addBg"),
        ("diff-remove-bg", alpha(c["ansi1"], 0.12), "k.diff.removeBg"),
        ("cursor", doc["cursor"], "the terminal cursor"),
    ]
    # k.ansi[i]: the terminal palette, also the six hues of the Files panel's kind icons (views/panels/files-parts.js).
    out += [(f"ansi-{i}", c[f"ansi{i}"], f"k.ansi[{i}]") for i in range(len(doc["ansi"]))]
    return out


def write_css():
    ui, mono = chain("UI_FONT_FALLBACK"), chain("MONO_FONT_FALLBACK")
    quote = lambda fs: ", ".join(f'"{f}"' for f in fs)
    lines = ["/* Generated by build.py from themes/lazuli-{light,dark}.json and mods/lazuli/ui/tokens.js. Do not edit.",
             "   Every name is the kit's: --bg-card is tokens().bg.card, --font-size-md is tokens().fontSize.md. */", ":root {"]
    lines.append(f"  --font-ui: {quote(ui)}, sans-serif;")
    lines.append(f"  --font-mono: {quote(mono)}, monospace;")
    for const, prefix in [("SPACE", "space"), ("RADIUS", "radius"), ("FONT_SIZE", "font-size"), ("LINE_HEIGHT", "line-height"),
                          ("WEIGHT", "weight"), ("ROW", "row"), ("ICON", "icon"), ("CONTROL", "control")]:
        for k, v in frozen(const).items():
            unit = "" if const == "WEIGHT" else "px"
            lines.append(f"  --{prefix}-{k}: {v}{unit};")
    lines.append("}")
    for mode in ("dark", "light"):
        lines.append(f':root[data-theme="{mode}"] {{')
        lines.append(f"  color-scheme: {mode};")
        for name, value, note in theme_vars(THEMES / f"lazuli-{mode}.json"):
            lines.append(f"  --{name}: {value}; /* {note} */")
        lines.append("}")
    (HERE / "tokens.css").write_text("\n".join(lines) + "\n")


# ---------- 2. icons.js ----------

SVG_BODY = re.compile(r"<svg[^>]*>(.*)</svg>", re.S)
SVG_VIEWBOX = re.compile(r'<svg[^>]*\sviewBox="([^"]+)"')
COMMENT = re.compile(r"<!--.*?-->", re.S)


def write_icons():
    icons = {}
    for f in sorted(KIT_ICONS.glob("*.svg")):
        m = SVG_BODY.search(f.read_text())
        if m:
            icons[f.stem] = re.sub(r"\s+", " ", m.group(1)).strip()
    # Shapes drawn in their own fill, under their file names: the joined tab's feet.
    shapes = {}
    for f in TAB_FEET:
        text = COMMENT.sub("", f.read_text())
        shapes[f.stem] = [SVG_VIEWBOX.search(text).group(1), re.sub(r"\s+", " ", SVG_BODY.search(text).group(1)).strip()]
    agents = {}
    text = SHARED_SPRITE.read_text()
    block = text[text.index("const agents = {"):]
    for line in block.splitlines()[1:]:
        if line.strip().startswith("};"):
            break
        agents.update(json.loads("{" + line.strip().rstrip(",") + "}"))
    out = ["// Generated by build.py. Do not edit. Lucide icons (ISC): mods/lazuli/ui/icons/; the joined tab's feet:",
           "// mods/lazuli/ui/tab-foot-*.svg; agent marks from ../shared/icons.js.",
           f"export const ICONS = {json.dumps(icons, ensure_ascii=False, indent=0)};",
           f"export const SHAPES = {json.dumps(shapes, ensure_ascii=False, indent=0)};",
           f"export const AGENTS = {json.dumps(agents, ensure_ascii=False, indent=0)};",
           "export function injectSprite() {",
           "  // Not display:none: Chrome drops gradient paint servers (the Codex mark) inside a display:none svg.",
           "  let s = '<svg xmlns=\"http://www.w3.org/2000/svg\" aria-hidden=\"true\" style=\"position:absolute;width:0;height:0;overflow:hidden\">';",
           "  for (const [n, b] of Object.entries(ICONS)) s += `<symbol id=\"i-${n}\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\">${b}</symbol>`;",
           "  for (const [n, [vb, b]] of Object.entries({ ...SHAPES, ...AGENTS })) s += `<symbol id=\"${n}\" viewBox=\"${vb}\">${b}</symbol>`;",
           "  document.body.insertAdjacentHTML(\"afterbegin\", s + \"</svg>\");",
           "}"]
    (HERE / "icons.js").write_text("\n".join(out) + "\n")
    return set(icons)


# ---------- 3. checks ----------

KEY = re.compile(r'^\s*"([A-Za-z0-9_.]+)":', re.M)


def catalog_keys(paths):
    keys = set()
    for p in paths:
        keys |= set(KEY.findall(p.read_text()))
    return keys


def check(icon_names):
    mine = {lang: catalog_keys([HERE / f"catalog.{lang}.js"]) for lang in LANGS}
    problems = [f"only in ko: {k}" for k in sorted(mine["ko"] - mine["en"])] + [f"only in en: {k}" for k in sorted(mine["en"] - mine["ko"])]
    known = {lang: mine[lang] | catalog_keys(sorted(MOD_CATALOG.glob(f"*.{lang}.js"))) for lang in LANGS}
    used, icons_used = set(), set()
    for f in SOURCES:
        src = (HERE / f).read_text()
        used |= set(re.findall(r'\bt\("([A-Za-z0-9_.]+)"', src))
        used |= set(re.findall(r'"((?:overview|shell|files|common)\.[A-Za-z0-9_.]+)"', src))
        icons_used |= set(re.findall(r'\b(?:icon|ib)\("([a-z0-9-]+)"', src))
        icons_used |= set(re.findall(r'\bicon: "([a-z0-9-]+)"', src))
    # Every glyph core/file-icons.js can name, so a resolver change that needs a new icon fails here, not in the picture.
    icons_used |= set(re.findall(r'"((?:file|folder)(?:-[a-z0-9]+)*)"', FILE_ICONS.read_text()))
    for lang in LANGS:
        problems += [f"missing {lang} key: {k}" for k in sorted(used - known[lang])]
    problems += [f"missing icon: {n}" for n in sorted(icons_used - icon_names)]
    if problems:
        sys.exit("check failed:\n  " + "\n  ".join(problems))
    print(f"catalog: {len(mine['en'])} scenario keys in both languages; {len(used)} keys used, all present; {len(icons_used)} icons, all present")


def chrome(args, timeout=120):
    if not Path(CHROME).exists():
        sys.exit(f"Chrome not found at {CHROME} (set CHROME=/path/to/binary)")
    return subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
                           "--force-prefers-reduced-motion",  # still frames: no half-faded pulse or half-turned spinner
                           f"--window-size={WIDTH},{HEIGHT}", "--virtual-time-budget=5000", *args],
                          check=True, capture_output=True, text=True, timeout=timeout)


def page_check(base, profile):
    """What each language's page drew without (main.js writes it on <body data-check>)."""
    problems = []
    for lang in LANGS:
        dom = chrome([f"--user-data-dir={profile}", "--dump-dom", f"{base}/screen.html?lang={lang}&theme={MODE}"]).stdout
        m = re.search(r'<body[^>]*\sdata-check="([^"]*)"', dom)
        if not m:
            problems.append(f"{lang}: the page did not report (data-check missing; did main.js fail?)")
            continue
        report = json.loads(html.unescape(m.group(1)))
        problems += [f"{lang}: {kind}: {item}" for kind, items in report.items() for item in items]
    if problems:
        sys.exit("page check failed:\n  " + "\n  ".join(problems))
    print("page: every key, symbol, line and font drawn in both languages")


# ---------- 4. screenshots ----------

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(ROOT))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def png_size(path):
    with open(path, "rb") as f:
        head = f.read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        sys.exit(f"{path}: not a PNG")
    return struct.unpack(">II", head[16:24])


def shrink(path):
    """Re-encodes a picture over MAX_BYTES with ffmpeg's best PNG compression; keeps it if that is not smaller."""
    if path.stat().st_size <= MAX_BYTES or not FFMPEG:
        return
    tmp = path.with_suffix(".tmp.png")
    subprocess.run([FFMPEG, "-loglevel", "error", "-y", "-i", str(path), "-compression_level", "100", "-pred", "mixed", str(tmp)],
                   check=True, timeout=120)
    if tmp.stat().st_size < path.stat().st_size:
        tmp.replace(path)
    else:
        tmp.unlink()


def shoot(base, profile):
    shots = HERE / "shots"
    shots.mkdir(exist_ok=True)
    for lang in LANGS:
        out = shots / f"overview-{lang}-{MODE}.png"
        out.unlink(missing_ok=True)
        chrome([f"--user-data-dir={profile}", f"--force-device-scale-factor={SCALE}", f"--screenshot={out}",
                f"{base}/screen.html?lang={lang}&theme={MODE}"])
        shrink(out)
        size = png_size(out)
        if size != (WIDTH * SCALE, HEIGHT * SCALE):
            sys.exit(f"{out.name}: {size[0]}x{size[1]}, expected {WIDTH * SCALE}x{HEIGHT * SCALE}")
        note = "" if out.stat().st_size <= MAX_BYTES else f" (over {MAX_BYTES:,} bytes)"
        print(f"{out.relative_to(HERE)}  {size[0]}x{size[1]}  {out.stat().st_size:,} bytes{note}")


def main():
    write_css()
    check(write_icons())
    server = serve()
    base = f"http://127.0.0.1:{server.server_address[1]}/{HERE.relative_to(ROOT).as_posix()}"
    if "--serve" in sys.argv:
        for lang in LANGS:
            print(f"{base}/screen.html?lang={lang}&theme={MODE}")
        print("(Ctrl-C stops)")
        try:
            threading.Event().wait()
        except KeyboardInterrupt:
            server.shutdown()
        return
    profile = HERE / ".chrome-profile"  # removed again below; keeps every write inside this folder
    try:
        page_check(base, profile)
        if "--check-only" not in sys.argv:
            shoot(base, profile)
    finally:
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    main()
