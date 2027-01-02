# Blood Syntax Highlighter

Highlight [Blood](https://github.com/anomalyco/blood) in a web page,
a terminal, Neovim, Zed or Cursor. The JavaScript API also exposes source
ranges for custom renderers. Editors recognize `.blood` and `.🩸`, including
the standard `package.blood` and `workspace.blood` manifests. Blood 0.0.30
is the primary target. CI checks the released compiler's lexical diagnostics
and compares both highlighting engines on all 7,022 tracked Blood sources.
Blood 0.0.28 remains a [tested legacy target](CONTRIBUTING.md#update-the-language-baseline).

## Try it

With Nix flakes, try the CLI from a checkout. See [Nix installation](docs/nix.md)
for Home Manager, NixOS, editor packages and the web demo.

```sh
nix run . -- --color=always --palette=truecolor examples/points.blood
```

For an npm build, use Node.js 22.18 or 24. The parser ships in C
and WebAssembly form. You can run the browser demo and CLI without the Blood
compiler or a Tree-sitter installation.

```sh
npm ci --ignore-scripts
npm run build
node dist/js/cli.js --color=always --palette=truecolor examples/points.blood
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [the local demo](http://127.0.0.1:8000/). Edit the sample, paste your own
code or copy escaped HTML for a code element. The demo works offline over
localhost. With Blood 0.0.30 installed, you can also run the sample's test
using `(cd examples && blood test --offline --engine vm)`.

## Blood Dark

The demo opens with the [Blood homepage](https://blood-lang.org/) palette.
Keywords and booleans use crimson `#dc1f3a` on near-black `#0a0a0a`. Functions
are white, types warm grey, literals gold and comments italic grey. Choose
**Light** in the demo for a white background.

<img src="docs/blood-dark.png" alt="Blood Dark highlighting the Point example with crimson keywords, white functions, warm gold literals and grey comments" width="590" />

- **Web** — Use `<pre class="blood" data-theme="dark">` to pin this look.
  Omit `data-theme` to follow the browser's preference.
- **Terminal** — On a 24-bit terminal, use `blood-highlight --palette=truecolor`
  on a dark background or `--palette=light` on a light one. The automatic
  fallback uses your terminal's red, yellow, grey and default foreground.
- **Neovim** — Dark backgrounds get Blood-specific colors automatically.
  Use `termguicolors` for exact RGB.
- **Zed** — Install both `zed` and `zed/blood-dark` from the same archive as
  [dev extensions](docs/native.md#select-blood-dark-in-zed). Pick **Blood Dark**.
- **Cursor and VS Code** — Install the VSIX and select **Blood Dark** under
  [Preferences: Color Theme](docs/cursor.md).

The Zed and Cursor themes apply to the editor window. Installation alone
leaves the active theme unchanged.

## Install an integration

Run `npm run package` on Linux or macOS to build the full set in `artifacts/`.
This step also needs Git, tar, unzip and a C compiler. Verify the resulting
checksums with `(cd artifacts && shasum -a 256 -c SHA256SUMS)`. To build just
one target, follow its linked guide. No registry publication is required.

| Target                                   | Local artifact                                     | First step                                                                            |
| ---------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [Web browsers](docs/web.md)              | `blood-web.tar.gz`                                 | Extract into a web root and serve over HTTP or HTTPS.                                 |
| [Shells and terminals](docs/terminal.md) | `thehumanworks-blood-syntax-highlighter-0.1.1.tgz` | Install with npm and pipe source into `blood-highlight`.                              |
| [Neovim](docs/native.md)                 | `blood-nvim-<platform>-<arch>.tar.gz`              | Extract the plugin under a native package `start` directory on the matching platform. |
| [Zed](docs/native.md)                    | `blood-zed.tar.gz`                                 | Extract, run `node zed/prepare.mjs`, then use **zed: install dev extension**.         |
| [Cursor and VS Code](docs/cursor.md)     | `blood-syntax-highlighter-0.1.1.vsix`              | Run **Extensions: Install from VSIX…** and select the archive.                        |

## Use the command in a script

`blood-highlight --format=json` emits exact source, UTF-16 token ranges, and
a syntax-recovery flag as one JSON object. The repository includes a
[Blood highlighting agent skill](.agents/skills/blood-highlighting/SKILL.md)
with safe machine-range examples. See the
[terminal guide](docs/terminal.md#get-source-ranges-in-a-script).

## Use the library

Install the local tarball in an application.

```sh
npm install ./artifacts/thehumanworks-blood-syntax-highlighter-0.1.1.tgz
```

```js
import { highlight, renderHtml, renderAnsi } from "@thehumanworks/blood-syntax-highlighter"

const result = await highlight("fn answer() -> u64 { 42 }")
const html = renderHtml(result)
const terminal = renderAnsi(result, { palette: "truecolor" })
for (const { start, end, scope } of result.tokens) {
  console.log(scope, result.source.slice(start, end))
}
```

See the [API and browser guide](docs/web.md) for repeated use, custom colors,
worker integration, rendering boundaries and resource limits.

## How the integrations fit together

The browser, CLI, Neovim and Zed share the same [grammar](grammar.js),
[scanner](src/scanner.c) and [highlight rules](queries/highlights.scm).
Cursor uses a declarative [TextMate grammar](editors/cursor/blood.tmLanguage.json).
Common fixtures compare both engines. A lexical grammar can assign different
roles to names, calls and punctuation. Tree-sitter also recovers incomplete
syntax. Use the Blood compiler for authoritative diagnostics.

- [Architecture and alternatives](docs/architecture.md)
- [Grammar coverage and known differences](docs/grammar.md)
- [Query vocabulary and editor mappings](docs/queries.md)
- [Formal specification and executable checks](spec/README.md)
- [Verification and measurements](docs/verification.md)
- [Contributing and updating Blood support](CONTRIBUTING.md)

See [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md)
for the upstream terms that apply to the grammar, editor definitions and runtime.
