# Neovim and Zed

Both editors recognize `.blood` and `.🩸` (U+1FA78) files. Use `package.blood`
and `workspace.blood` for manifests. Syntax highlighting runs independently
of the Blood compiler and language server. Both packages include syntax colors
from the code examples on [blood-lang.org](https://blood-lang.org/).

## Neovim

Use Neovim 0.11.6 or newer with Tree-sitter ABI 15. The plugin includes its
own compiled parser, highlight query, filetype detection and `//` comment
settings. It starts highlighting when the filetype plugin runs. The default
Neovim configuration already enables filetype plugins.

Choose the archive matching the operating system and CPU of **Neovim**. The
Linux x86-64 archive is named `blood-nvim-linux-x64.tar.gz`. An Apple Silicon
build produces `blood-nvim-darwin-arm64.tar.gz`. For other Linux or macOS
architectures or a different system C library, build locally as described below.

Quit Neovim before installing. Adjust the archive path to your download.
Use a fresh destination, setting aside any older installation first.

```sh
archive=artifacts/blood-nvim-linux-x64.tar.gz
data=$(nvim --headless -u NONE -i NONE -n +'lua io.write(vim.fn.stdpath("data"))' +qa)
plugin="$data/site/pack/blood/start/blood"
mkdir -p "$plugin"
tar -xzf "$archive" --strip-components=1 -C "$plugin"
```

Restart Neovim and open a Blood file. Run `:set filetype?` to check for
`blood`, then `:Inspect` with the cursor over a function name.

### Blood Dark in Neovim

With `background=dark`, the plugin supplies Blood-specific colors and italic
comments automatically. Use a terminal with `termguicolors` enabled for the
exact RGB values. Other terminals use approximate ANSI colors. Your editor
background, other filetypes and light themes keep their own colors.

To use your colorscheme for Blood too, add this line to `init.lua` before
opening a Blood file.

```lua
vim.g.blood_dark = false
```

To override just one color, set a
[language-specific highlight](https://github.com/neovim/neovim/blob/v0.11.6/runtime/doc/treesitter.txt#L320-L327).
The plugin leaves existing definitions alone. Reloading a colorscheme can
clear custom groups, so repeat the override on `ColorScheme` if needed.

```lua
vim.api.nvim_set_hl(0, "@function.call.blood", { link = "Function" })
```

A language server can add higher-priority
[semantic highlights](https://github.com/neovim/neovim/blob/v0.11.6/runtime/doc/lsp.txt#L440-L454).
The plugin supplies defaults for Blood’s semantic token types too. Check
`:Inspect` for groups such as `@lsp.type.method.blood` when customizing them.

### Troubleshooting Neovim

[Neovim loads the first matching parser and query](https://github.com/neovim/neovim/blob/v0.11.6/runtime/doc/treesitter.txt).
Check for conflicts if another Blood integration was installed previously.

```vim
:lua vim.print(vim.api.nvim_get_runtime_file("parser/blood.*", true))
:lua vim.print(vim.api.nvim_get_runtime_file("queries/blood/highlights.scm", true))
```

Disable any stale copy and restart the editor. Neovim can also infer the
original filetype of backup files ending in `.bak`. To uninstall, quit Neovim
and remove just the installed `pack/blood/start/blood` directory.

## Zed

The extension provides highlights, bracket matching, indentation and a code
outline. It uses [Zed’s dev extension workflow](https://zed.dev/docs/extensions/developing-extensions).
Keep the installation folder in a permanent, writable location. Zed uses Git
and compiles the parser to WebAssembly. It can download the WASI SDK on first
use. To reuse an existing SDK, set `WASI_SDK_PATH` to the directory containing
`bin/clang` in Zed’s environment.

### Install the portable source archive

Use Node.js 22.14 or newer and Git 2.32 or newer. Extract to a fresh location.

```sh
target="$HOME/.local/share/blood-syntax-highlighter"
mkdir -p "$target"
tar -xzf artifacts/blood-zed.tar.gz -C "$target"
node "$target/zed/prepare.mjs"
```

The preparation step clones the bundled C sources into a local bare Git
repository. It sets a [local grammar URL](https://zed.dev/docs/extensions/languages#grammar)
and revision in the extracted `extension.toml`. This works without access to
the project’s GitHub repository. In Zed run **zed: install dev extension** and
select the `zed` directory printed by the command. Open a Blood file and check
that the language selector reads **Blood**. Run **zed: open log** to diagnose
build problems.

### Select Blood Dark in Zed

The same archive contains a companion theme. Zed
[packages themes separately from languages](https://github.com/zed-industries/zed/blob/9ee3c503a4bbbc6b4a0f8a789acca4871d773223/crates/extension_cli/src/main.rs#L365-L376).
Installing either extension leaves your current theme selected.

1. Run **zed: install dev extension** again and select `$target/zed/blood-dark`.
2. Open the [theme selector](https://zed.dev/docs/appearance) with
   `Ctrl+K Ctrl+T` on Linux or `Cmd+K Cmd+T` on macOS.
3. Choose **Blood Dark** and press Enter. This selects an editor-wide theme.
   Return to the selector to restore your previous theme.

To upgrade or move the installation, uninstall the dev extensions from Zed,
extract a fresh archive to its new location and repeat preparation. Remove
the old directory once Zed no longer uses it.

### Install directly from a Git checkout

When Git has access to the repository and the pinned revision, choose
`editors/zed` directly in **zed: install dev extension**. Zed fetches the
committed parser at the pinned revision. Install `editors/zed/blood-dark`
separately to use the optional theme. To test uncommitted parser changes, use
the portable archive built from the working tree.

## Build and verify

From the repository root with Node.js, Git and tar installed, run either
build command, or omit the editor name to build both. The Neovim build also
needs a C compiler. Select it with `CC` if needed. On Linux, the build
asks Nix compiler wrappers to leave local store paths out of the parser's
ELF search path. This applies only to that compiler invocation. The smoke
test rejects a parser containing the build directory or a Nix store path.

```sh
node scripts/native.mjs nvim
node scripts/native.mjs zed
npm run test:native
```

The builds replace their own directories in `dist/` and write archives in
`artifacts/`. Use the archives for lasting installations. The smoke test
extracts both packages into a temporary home, checks the Zed grammar by
fetching its pinned sources and starts a real headless Neovim. It checks both
sets of queries against the shared [role fixture](../tests/queries/roles.json),
compares rendered Neovim cells with the shared palette and exercises edits,
filetype changes, light and dark backgrounds, overrides and the opt-out.

On Linux x86-64, set `ZED_EXTENSION_CLI` to the
[Zed registry packager](https://github.com/zed-industries/zed/blob/9ee3c503a4bbbc6b4a0f8a789acca4871d773223/crates/extension_cli/src/main.rs)
and `WASI_SDK_PATH` to a WASI SDK 25 installation to also compile and load
the grammar and validate the theme with Zed’s tooling. [The CI setup](../scripts/zed-ci.sh) pins both
downloads. This check does not open a GUI.

### Update a grammar pin

Commit the regenerated parser, scanner and headers together first. In a
follow-up commit set `rev` under `[grammars.blood]` in
`editors/zed/extension.toml` to that commit’s full SHA. Keep the commit
reachable from the branch Zed will fetch. Run `node scripts/check-zed-pin.mjs`
with full Git history to compare the pinned files to the current build inputs.
Query changes alone do not require a new grammar pin. Run `npm run sync` after
editing shared queries or the [palette](../scripts/palette.mjs). Zed’s `overrides.scm` defines editor-specific scopes
for quote pairing and stays alongside its language configuration.
