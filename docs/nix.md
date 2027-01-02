# Nix installation

The flake builds the CLI, web demo and editor integrations independently
of the Blood compiler, formatter and language server. It targets Linux on
x86-64 and ARM64, and macOS on Apple Silicon. The pinned Nixpkgs revision
has dropped Intel Mac support.

With `nix-command` and `flakes` enabled, run these commands in a checkout.

```sh
nix build
./result/bin/blood-highlight --version
nix run .#blood-highlight -- --palette=truecolor --color=always examples/points.blood
echo 'fn answer() -> i64 { 42 }' | nix run . -- --color=always
nix run . -- --format=json examples/points.blood
```

## Home Manager and NixOS

Add the following input to your flake and include `highlight` in the
arguments to `outputs`. For a checkout on disk, use a URL such as
`path:/absolute/path/to/blood-syntax-highlighter`.

```nix
inputs.highlight.url = "github:thehumanworks/blood-syntax-highlighter";
```

Import the matching module in your configuration. Each example below
uses `highlight` from the surrounding flake's `outputs` function.

**Home Manager** — Add this module to the `modules` list of
`homeManagerConfiguration` or inside a Home Manager user's configuration.

```nix
{
  imports = [ highlight.homeModules.default ];
  programs.blood-syntax-highlighter.enable = true;
}
```

**NixOS** — Add this module to the `modules` list of `nixosSystem` for
a system-wide command.

```nix
{
  imports = [ highlight.nixosModules.default ];
  programs.blood-syntax-highlighter.enable = true;
}
```

Both modules default to disabled. Enabling either installs `blood-highlight`
without changing any editors or themes. The modules use your system's
`pkgs` and work without an overlay. Set
`programs.blood-syntax-highlighter.package` to override the CLI, for example
to `highlight.packages.${pkgs.stdenv.hostPlatform.system}.default` to use
the flake's locked build.

Both module sets also expose `blood-syntax-highlighter` as an alias for
`default`. The compatibility alias `homeManagerModules` for `homeModules`
can produce an “unknown flake output” warning on some Nix versions.

For direct use in package lists, `highlight.overlays.default` adds
`pkgs.blood-syntax-highlighter` with the same editor and web attributes
as the flake. Without flakes, run `nix-build` using your own `<nixpkgs>`,
or use `pkgs.callPackage /path/to/blood-syntax-highlighter/nix/package.nix { }`.
The module files [home-manager.nix](../nix/home-manager.nix) and
[nixos.nix](../nix/nixos.nix) can also be imported directly.

## Choose an integration

The following snippets use `assets` in a module scoped like this.

```nix
{ pkgs, ... }:
let
  assets = highlight.packages.${pkgs.stdenv.hostPlatform.system};
in
{
  # Add the desired settings here.
}
```

### Neovim

For an existing Home Manager Neovim setup, enable the plugin alongside
the CLI. This requires `programs.neovim.enable = true`.

```nix
programs.blood-syntax-highlighter = {
  enable = true;
  enableNeovim = true;
};
```

Alternatively, install only the plugin through Home Manager.

```nix
programs.neovim.plugins = [ assets.neovim-plugin ];
```

On NixOS, add the following to your existing
`programs.neovim.configure.packages` definition. Keep all packages in the
same definition because NixOS merges `configure` only at the top level.
Enabling the NixOS Neovim module itself changes how Neovim loads your init file.

```nix
programs.neovim.configure.packages.blood.start = [ assets.neovim-plugin ];
```

The plugin contains filetype detection, queries and a compiled parser.
See [Neovim](native.md#neovim) for Blood Dark, overrides and diagnostics.

### Cursor and VS Code

Add the extension to the profile of a Home Manager editor configuration.
Pick the line matching your editor and keep your other extensions.

```nix
programs.cursor.profiles.default.extensions = [ assets.vscode-extension ];
programs.vscode.profiles.default.extensions = [ assets.vscode-extension ];
```

If you installed the editor separately, Home Manager can manage just the
extension. This example uses Cursor. Replace `cursor` with `vscode` for VS Code.

```nix
programs.cursor = {
  enable = true;
  package = null;
  profiles.default.extensions = [ assets.vscode-extension ];
};
```

For manual installation, build the VSIX file and select
**Extensions: Install from VSIX…**. See [the VSIX guide](cursor.md)
to select Blood Dark.

```sh
nix build .#vsix --out-link result-blood.vsix
```

### Zed

Zed prepares and compiles a dev extension in a writable, permanent directory.
Choose a fresh directory each time. The store output includes a local Git
bundle and a separate Blood Dark theme.

```sh
src=$(nix build .#zed --no-link --print-out-paths)
target="$HOME/.local/share/blood-syntax-highlighter/zed"
mkdir -p "$(dirname "$target")"
mkdir "$target" && cp -R "$src/." "$target/" &&
  chmod -R u+w "$target" && nix develop -c node "$target/prepare.mjs"
```

In Zed run **zed: install dev extension** and choose the printed directory.
Repeat for `$target/blood-dark` if desired. Zed may download a WASI SDK when
it first compiles the parser. See [the Zed guide](native.md#zed) for details.
For just the theme, Home Manager can link the JSON directly.

```nix
xdg.configFile."zed/themes/blood-dark.json".source =
  "${assets.zed}/blood-dark/themes/blood-dark.json";
```

### Web demo

Use `assets.web` as the root of a static site or try it locally.

```sh
nix build .#web --out-link result-web
nix develop -c python3 -m http.server 8000 --bind 127.0.0.1 --directory result-web
```

Open [the demo](http://127.0.0.1:8000/). The CLI and web output share
the same TypeScript build, verified grammar Wasm and Blood Dark palette.

## Development and verification

`nix develop` supplies Node.js 24, a C compiler, Git, Neovim, Tree-sitter,
Python 3.12, uv, unzip and Nix tools. Run `npm ci --ignore-scripts` before editing
and running the npm scripts locally. For exact grammar and Wasm regeneration
use the [pinned generator and WASI SDK](../CONTRIBUTING.md#set-up-a-checkout).
The shell's Tree-sitter CLI is for query testing. Run the formal checks
in a temporary environment with the pinned Z3 version.

```sh
nix develop -c uv run --python 3.12 --with-requirements spec/requirements.txt npm run spec
```

`nix flake check` checks Nix formatting, module defaults and overrides,
headless Neovim, installed CLI output, web assets, the VSIX and its unpacked
extension, and a local Git fetch from the prepared Zed copy. It also builds
a Home Manager profile and verifies the Cursor and VS Code extension files
and the Zed theme without launching any graphical editor. The build uses
`package-lock.json` with a fixed npm cache hash. After a dependency change,
run `nix develop -c prefetch-npm-deps package-lock.json` and update
`npmDepsHash` in [package.nix](../nix/package.nix). Keep `flake.lock` in
version control and run the checks after updating it.
