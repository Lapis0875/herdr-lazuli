// The kind icons of the Files panel's rows (views/panels/files-rows.js): which glyph under ui/icons/ (Lucide) and
// which tone a file or folder gets, from its name alone or, for a folder, also from the names that sit directly
// inside it: FOLDER_MARKERS, a repository and the build and package manifests, defined here only (views/files-ops.js
// `directory` reports which of them each listed folder holds, as its `markers`).
// Pure: no colors here; the view turns a tone into a color of the shown theme.
//
// Tones: neutral (secondary text), muted (tertiary text: generated, vendored, locked, hidden or unknown), and the
// six hues of the theme's terminal palette, red, green, yellow, blue, magenta and cyan, which every theme tunes to
// read on its own background. A hue follows the language or the kind, the nearest of the six to the color its
// community uses: JavaScript and JSON yellow, TypeScript, Python, C and Markdown blue, Go and Dart cyan, Rust,
// Swift, Ruby and HTML red, Node and shell green, images, audio and video magenta.
//
// Files, the first rule that applies, names compared without case:
//   1. A well-known name. Build and package manifests (package.json, Cargo.toml, go.mod, pom.xml, Dockerfile, …)
//      are a box in their language's hue; lockfiles (package-lock.json, yarn.lock, Cargo.lock, go.sum, …) a lock,
//      muted; README* a text page, blue; LICENSE*, COPYING*, NOTICE* a badge; .gitignore and every other
//      dot-*ignore a minus, muted; .gitattributes, .gitmodules, .editorconfig and dot-*rc files a cog, muted;
//      .env* and SSH keys a key; tsconfig*.json and *.config.{js,ts,…} a cog in their language's hue; shell
//      startup files and Makefile a terminal; tests (*.test.*, *.spec.*, *_test.go, test_*.py, FooTest.java) a
//      check, green.
//   2. The extension, the longest known one first, so `a.d.ts` is a declaration file and not TypeScript, and
//      `a.tar.gz` an archive whatever `gz` alone would say. A dotfile's leading dot starts its name: `.notes.md`
//      has the extension `md`, `.profile` none.
//   3. Else a plain page, muted.
// Folders choose glyph and tone apart:
//   glyph  a repository (`.git` inside) the branching folder; else a project (a manifest inside) the rooted
//          folder; else a well-known name (src, tests, docs, assets, scripts, config, build output,
//          dependencies, .github, …) its own folder; else the plain folder, open or closed. A well-known
//          folder keeps its glyph open or closed: the chevron says which.
//   tone   the project's language; else the well-known name's, when its glyph shows; else muted for a hidden
//          folder, neutral otherwise. With several manifests the most specific decides (PROJECT_ORDER):
//          Cargo.toml, go.mod, Package.swift, pom.xml, build.gradle(.kts), pyproject.toml, pubspec.yaml,
//          composer.json, Gemfile, CMakeLists.txt, deno.json, package.json, requirements.txt, so a Rust or Python
//          project that keeps a package.json for its tooling stays Rust or Python.
// So a Rust repository is the branching folder in red, a Node package inside a monorepo the rooted folder in
// green, a repository without a manifest the branching folder, neutral, and markers win over a well-known name
// (a `docs` site with a package.json is a Node project). `project` and `repo` in the result say which, for a
// tooltip.

/** Every tone a resolver returns. */
export const TONES = Object.freeze(["neutral", "muted", "red", "green", "yellow", "blue", "magenta", "cyan"]);

/** The markers that make a folder a project, most specific first, with the project's kind. */
const PROJECT_ORDER = Object.freeze([
  ["Cargo.toml", "rust"],
  ["go.mod", "go"],
  ["Package.swift", "swift"],
  ["pom.xml", "maven"],
  ["build.gradle", "gradle"],
  ["build.gradle.kts", "gradle"],
  ["pyproject.toml", "python"],
  ["pubspec.yaml", "dart"],
  ["composer.json", "php"],
  ["Gemfile", "ruby"],
  ["CMakeLists.txt", "cmake"],
  ["deno.json", "deno"],
  ["package.json", "node"],
  ["requirements.txt", "python"],
]);

/** The exact names whose presence directly inside a folder folderIcon reads: a repository (`.git`), then every
 *  project manifest in PROJECT_ORDER. The one list: views/files-ops.js checks these in each listed folder. */
export const FOLDER_MARKERS = Object.freeze([".git", ...PROJECT_ORDER.map(([m]) => m)]);

/** Each project kind's tone. */
const PROJECT_TONE = Object.freeze({
  rust: "red",
  go: "cyan",
  swift: "red",
  maven: "yellow",
  gradle: "yellow",
  python: "blue",
  dart: "cyan",
  php: "magenta",
  ruby: "red",
  cmake: "magenta",
  deno: "neutral",
  node: "green",
});

/** Every project kind folderIcon can report (`files.project.<kind>` names it). */
export const PROJECT_KINDS = Object.freeze(Object.keys(PROJECT_TONE));

const look = (icon, tone) => Object.freeze({ icon, tone });

/** A table from space-separated keys, each to the same look. */
function table(rows) {
  const out = new Map();
  for (const [icon, tone, keys] of rows) for (const key of keys.split(/\s+/).filter(Boolean)) out.set(key, look(icon, tone));
  return out;
}

const FILE = look("file", "muted");

/** Whole file names, lower case. */
const NAMES = table([
  ["file-box", "green", "package.json"],
  ["file-box", "neutral", "deno.json deno.jsonc"],
  ["file-box", "red", "cargo.toml package.swift gemfile podfile build.sbt"],
  ["file-box", "cyan", "go.mod go.work pubspec.yaml"],
  ["file-box", "blue", "pyproject.toml pipfile dockerfile containerfile"],
  ["file-box", "magenta", "composer.json cmakelists.txt mix.exs"],
  ["file-box", "yellow", "pom.xml build.gradle build.gradle.kts settings.gradle settings.gradle.kts"],
  [
    "file-lock",
    "muted",
    "package-lock.json npm-shrinkwrap.json yarn.lock pnpm-lock.yaml bun.lock bun.lockb deno.lock cargo.lock gemfile.lock " +
      "poetry.lock pipfile.lock uv.lock pdm.lock composer.lock go.sum go.work.sum package.resolved pubspec.lock mix.lock " +
      "flake.lock podfile.lock gradle.lockfile packages.lock.json cartfile.resolved",
  ],
  ["file-terminal", "neutral", "makefile gnumakefile justfile .justfile procfile gradlew gradlew.bat mvnw mvnw.cmd"],
  ["file-terminal", "red", "rakefile"],
  [
    "file-terminal",
    "green",
    ".bashrc .bash_profile .bash_login .bash_logout .bash_aliases .zshrc .zshenv .zprofile .zlogin .zlogout .profile .envrc",
  ],
  [
    "file-cog",
    "muted",
    ".gitattributes .gitmodules .gitconfig .gitmessage .mailmap .git-blame-ignore-revs .editorconfig .node-version " +
      ".python-version .ruby-version .tool-versions .terraform-version",
  ],
  ["file-cog", "neutral", "codeowners"],
  ["file", "muted", ".gitkeep .keep .ds_store thumbs.db desktop.ini"],
  ["file-key", "yellow", "id_rsa id_dsa id_ecdsa id_ed25519 authorized_keys known_hosts .htpasswd .netrc .pgpass"],
  ["file-text", "neutral", "changelog changes authors contributors maintainers todo"],
]);

/** Extensions, lower case, without the leading dot; compound ones (`d.ts`, `tar.gz`) too. */
const EXTENSIONS = table([
  ["file-code", "yellow", "js mjs cjs jsx ipynb java jsp gradle ml mli nim zig"],
  ["file-code", "blue", "ts mts cts tsx py pyi pyw pyx pxd c h m mm vb lua luau r rmd pl pm nix css"],
  ["file-code", "muted", "d.ts d.mts d.cts min.js min.mjs min.css"],
  ["file-code", "magenta", "kt kts cc cpp cxx c++ hh hpp hxx h++ ipp inl tpp ino php phtml ex exs eex heex hs lhs jl tf tfvars hcl el cmake graphql gql scss sass less styl"],
  ["file-code", "red", "scala sc rs swift rb erb rake ru erl hrl html htm xhtml svelte astro"],
  ["file-code", "cyan", "groovy gvy go fs fsi fsx dart elm proto xml xsd xsl xslt xaml"],
  ["file-code", "green", "cs csx clj cljs cljc edn vim vue"],
  ["file-code", "neutral", "asm s wat jinja j2 hbs handlebars mustache ejs njk liquid twig"],
  ["file-box", "red", "gemspec"],
  ["file-box", "green", "csproj"],
  ["file-box", "cyan", "fsproj"],
  ["file-box", "blue", "vbproj dockerfile"],
  ["file-box", "magenta", "sln"],
  ["file-terminal", "green", "sh bash zsh fish ksh csh tcsh command"],
  ["file-terminal", "blue", "ps1 psm1 psd1"],
  ["file-terminal", "neutral", "bat cmd mk"],
  ["file-braces", "yellow", "json jsonc json5 jsonl ndjson geojson har webmanifest"],
  ["file-braces", "muted", "map tsbuildinfo"],
  ["file-cog", "neutral", "yaml yml toml ini cfg conf config properties plist prefs xcconfig"],
  ["file-key", "yellow", "env pem key crt cer cert der csr p12 pfx p7b jks keystore pub asc gpg sig kdbx ppk"],
  ["file-lock", "muted", "lock lockb"],
  ["file-spreadsheet", "green", "csv tsv xls xlsx xlsm ods numbers parquet arrow feather"],
  ["file-text", "blue", "md markdown mdx mdown mkd doc docx odt pages"],
  ["file-text", "neutral", "txt text rst adoc asciidoc org tex ltx sty bib rtf epub nfo"],
  ["file-text", "muted", "log"],
  ["file-text", "red", "pdf ppt pptx odp"],
  ["file-image", "magenta", "png jpg jpeg gif webp avif bmp ico icns tif tiff heic heif svg psd ai sketch fig xcf jxl raw cr2 nef dng eps"],
  ["file-play", "magenta", "mp4 m4v mov mkv webm avi wmv flv mpg mpeg 3gp ogv"],
  ["file-music", "magenta", "mp3 wav flac ogg oga opus m4a aac aiff aif mid midi wma caf"],
  [
    "file-archive",
    "yellow",
    "zip tar gz tgz bz2 tbz tbz2 xz txz zst tzst lz lz4 lzma 7z rar cab jar war ear whl egg deb rpm apk ipa aab dmg iso " +
      "pkg msi appimage snap crx xpi vsix nupkg gem tar.gz tar.bz2 tar.xz tar.zst tar.lz tar.lz4 tar.lzma",
  ],
  ["file-type", "neutral", "ttf otf woff woff2 eot ttc fon pfb"],
  ["file-database", "yellow", "sql"],
  ["file-database", "neutral", "sqlite sqlite3 db db3 duckdb mdb accdb realm"],
  ["file-digit", "muted", "exe dll so dylib a o obj lib bin class pyc pyo wasm elf node"],
  ["file-diff", "neutral", "diff patch"],
]);

/** Folder names, lower case. */
const FOLDERS = table([
  ["folder-code", "blue", "src source sources lib libs app apps pkg packages internal cmd crates modules components"],
  ["folder-code", "green", "scripts script bin tools tool hack .bin"],
  ["folder-check", "green", "test tests __tests__ spec specs e2e testdata test-data __mocks__ fixtures __fixtures__ cypress playwright"],
  ["folder-bookmark", "neutral", "doc docs documentation documents wiki man manual guide guides"],
  [
    "folder-kanban",
    "magenta",
    "assets asset images image img imgs icons public static media res resources fonts artwork pictures photos movies " +
      "videos music audio sounds www wwwroot",
  ],
  ["folder-cog", "neutral", "config configs conf cfg settings etc .config"],
  ["folder-cog", "muted", ".vscode .idea .zed .fleet .devcontainer .circleci .buildkite"],
  ["folder-git", "muted", ".github .gitlab .gitea .forgejo .husky .githooks"],
  [
    "folder-output",
    "muted",
    "build builds dist out output target obj coverage .next .nuxt .output .svelte-kit .vercel .netlify .nyc_output .turbo " +
      ".cache .parcel-cache __pycache__ .pytest_cache .mypy_cache .ruff_cache .tox .gradle .build deriveddata .dart_tool " +
      ".angular .expo .docusaurus .astro storybook-static",
  ],
  [
    "folder-archive",
    "muted",
    "node_modules vendor bower_components jspm_packages pods carthage .venv venv virtualenv .virtualenv .pnpm-store .yarn " +
      "third_party third-party thirdparty external externals deps _deps .bundle elm-stuff .stack-work",
  ],
  ["folder-archive", "neutral", "archive archives backup backups"],
  ["folder-key", "yellow", ".ssh .gnupg secrets certs certificates keys"],
  ["folder-lock", "neutral", "private"],
  ["folder-down", "neutral", "downloads"],
]);

/** A source-code extension's tone, for the rules that keep a file's language hue under another glyph. */
const codeTone = (ext) => {
  const hit = EXTENSIONS.get(ext);
  return hit?.icon === "file-code" ? hit.tone : null;
};

/** The look an extension gives, trying the last three, two, then one dot-separated parts of `base`. */
function byExtension(base) {
  const parts = base.split(".");
  for (let n = Math.min(3, parts.length - 1); n >= 1; n--) {
    const hit = EXTENSIONS.get(parts.slice(-n).join("."));
    if (hit) return hit;
  }
  return null;
}

/** A file name's look by rule 1's patterns, or null. `lower` is `name` in lower case. */
function byPattern(name, lower) {
  if (/^readme(\.|$)/.test(lower)) return look("file-text", "blue");
  if (/^(license|licence|copying|unlicense|notice|patents)([._-]|$)/.test(lower)) return look("file-badge", "neutral");
  if (/^\.env(\.|$)/.test(lower)) return look("file-key", "yellow");
  if (/^(dockerfile|containerfile)[.-]/.test(lower) || /^(docker-)?compose([.-][^/]*)?\.ya?ml$/.test(lower)) return look("file-box", "blue");
  if (/^tsconfig([.-].*)?\.json$/.test(lower)) return look("file-cog", "blue");
  if (/^jsconfig([.-].*)?\.json$/.test(lower)) return look("file-cog", "yellow");
  if (/^requirements([._-].*)?\.(txt|in)$/.test(lower)) return look("file-box", "blue");
  if (/^\.[a-z0-9_-]*ignore$/.test(lower)) return look("file-minus", "muted");
  if (/^\.[a-z0-9_-]+rc(\.[a-z0-9]+)?$/.test(lower)) return look("file-cog", "muted");
  const config = /\.config\.([cm]?[jt]s)$/.exec(lower);
  if (config) return look("file-cog", codeTone(config[1]) ?? "neutral");
  // Tests: a test or spec part before a code extension, Go's and Python's _test, Python's test_, FooTest.java.
  const parts = lower.replace(/^\.+/, "").split(".");
  const ext = parts.length > 1 ? parts[parts.length - 1] : "";
  if (codeTone(ext)) {
    const stem = parts.slice(0, -1).join(".");
    if (/\.(test|spec)$/.test(stem) || /_(test|spec)$/.test(stem) || (ext === "py" && /^test_/.test(stem)) || /.Tests?\.[A-Za-z]+$/.test(name)) {
      return look("file-check", "green");
    }
  }
  return null;
}

/** The glyph and tone for a file named `name`: `{icon, tone}`. */
export function fileIcon(name) {
  const lower = String(name ?? "").toLowerCase();
  if (!lower) return FILE;
  const named = NAMES.get(lower) ?? byPattern(String(name), lower);
  if (named) return named;
  // A dotfile's leading dots start its name, not an extension.
  return byExtension(lower.replace(/^\.+/, "")) ?? FILE;
}

/** The glyph and tone for a folder named `name`: `{icon, tone, project, repo}`. `open`: its contents show.
 *  `markers`: the FOLDER_MARKERS directly inside it (views/files-ops.js `directory` reports them). `project`: the
 *  deciding manifest's kind (one of PROJECT_KINDS) or null; `repo`: a `.git` is inside. */
export function folderIcon(name, { open = false, markers = [] } = {}) {
  const lower = String(name ?? "").toLowerCase();
  const inside = Array.isArray(markers) ? markers : [];
  const repo = inside.includes(".git");
  const project = PROJECT_ORDER.find(([marker]) => inside.includes(marker))?.[1] ?? null;
  const known = FOLDERS.get(lower) ?? null;
  const icon = repo ? "folder-git-2" : project ? "folder-root" : known ? known.icon : open ? "folder-open" : "folder";
  const tone = project ? PROJECT_TONE[project] : known && !repo ? known.tone : lower.startsWith(".") ? "muted" : "neutral";
  return { icon, tone, project, repo };
}

/** Every glyph the resolvers return, for a check that each has its file under ui/icons/. */
export const ICON_NAMES = Object.freeze(
  [
    ...new Set([
      ...[NAMES, EXTENSIONS, FOLDERS].flatMap((m) => [...m.values()].map((v) => v.icon)),
      // The patterns' and folderIcon's own glyphs.
      ...["file", "file-text", "file-badge", "file-key", "file-box", "file-cog", "file-minus", "file-check"],
      ...["folder", "folder-open", "folder-git-2", "folder-root"],
    ]),
  ].sort(),
);
