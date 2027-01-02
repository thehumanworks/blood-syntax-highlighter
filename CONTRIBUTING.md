# Contributing

Changes should explain which Blood syntax or host behavior they affect and
include a failing example before the fix. Keep examples small enough to inspect.
Compare disputed syntax against the [compiler](https://github.com/anomalyco/blood/tree/c3b7430d145ebedb7248e0b92a86780d14c8c211/compiler/syntax)
and record the version and accepted inputs.

## Set up a checkout

Use Node.js 22.18 or 24, npm, Git, Python 3, a C11 compiler, tar, unzip and
Neovim 0.11.6 or newer. Install the
[Tree-sitter CLI 0.26.11](https://github.com/tree-sitter/tree-sitter/releases/tag/v0.26.11)
on your PATH for native grammar checks. The Wasm build uses
[WASI SDK 29](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-29).
Set `TREE_SITTER_WASI_SDK_PATH` to its root or let
`tree-sitter build --wasm` download it. CI pins tool archives and verifies
their digests in [scripts/ci-tools.sh](scripts/ci-tools.sh).

```sh
npm ci --ignore-scripts
npm run build
npm run lint
npm test
```

`npm run build` writes `lib/generated.ts` and browser files under `dist/`.
It verifies the Wasm and parser input hashes before compiling TypeScript.
Use `npm run format` for authored TypeScript, JavaScript, styles and docs.
Keep generated C, headers and the upstream grammar style intact.

## Verify a change

| Command                          | Evidence                                                                  |
| -------------------------------- | ------------------------------------------------------------------------- |
| `npm run check:types`            | Strict TypeScript checks after a build                                    |
| `npm run check:sync`             | Byte-for-byte editor queries, CSS and theme projections                   |
| `tree-sitter test`               | Grammar trees and highlight assertions                                    |
| `npm run check:wasm`             | Rebuild from C and compare exact bytes                                    |
| `node scripts/check-zed-pin.mjs` | Match the Zed revision with all current C and header files                |
| `npm run benchmark`              | Cold initialization, warm parsing and rendering measurements              |
| `npm run package`                | Local tarballs, platform plugin, VSIX and `SHA256SUMS`                    |
| `npm run smoke`                  | Offline npm installs, browser, terminal, Neovim and editor package checks |

The pin check needs the grammar commit in local Git history. A shallow clone
may need `git fetch --unshallow` first. The release smoke tests use independent
temporary installations. Install a Playwright browser first.

```sh
npx --no-install playwright install chromium
npm run package
npm run smoke
```

Set `CHROMIUM_PATH` to use a system Chromium executable instead. For the CI
browser matrix, install the three engines and run the browser package check.

```sh
npx --no-install playwright install chromium firefox webkit
BROWSERS=chromium,firefox,webkit node tests/package.mjs
```

For the Zed registry CLI and actual Cursor application checks see
[the native guide](docs/native.md) and [the VSIX guide](docs/cursor.md).
Use isolated user profiles when testing development extensions.

Run the [formal checks](spec/README.md) with a Python environment containing
the pinned Z3 package. For example, with [uv](https://docs.astral.sh/uv/),
run the following from the repository root.

```sh
uv run --python 3.12 --with-requirements spec/requirements.txt npm run spec
CC=clang node spec/lexical.mjs --sanitize
```

## Update the palette

Edit `scripts/palette.mjs` for role or color changes. Run `npm run sync` to
refresh the CSS, Neovim groups, Zed theme, Cursor theme and editor queries.
Run `npm run build` before testing the JavaScript library. Inspect both theme
settings in the demo and run the packaged browser, terminal and editor tests.
The expected colors in the tests are independent of the generator. Check
the [reference palette](docs/architecture.md#blood-dark) before updating them.

## Update the language baseline

1. Pin the new Blood revision. Review the compiler token inventory, parser
   and accepted examples, along with the upstream editor grammars and licenses.
   Record upstream changes and local exceptions in [the grammar notes](docs/grammar.md).
2. Add focused cases to `test/corpus/`, `test/highlight/`, `tests/queries/`,
   `tests/cursor/` and the [cross-engine tests](tests/compatibility.test.mjs)
   as applicable. Include an incomplete version for editor recovery.
3. Edit `grammar.js` and `src/scanner.c` together when changing external
   symbols. Run `tree-sitter generate --abi 15`. Review `src/node-types.json`
   and update `queries/highlights.scm`. Check the other queries, external
   token IDs and the assumptions in [the lexer model](spec/lexical.md).
4. Run `npm run build:wasm` and `npm run sync`. Never hand-edit generated
   editor queries or themes. Add new scopes to `lib/types.ts` and choose their
   roles in `scripts/palette.mjs`. Check host mappings in `scripts/native-themes.mjs`.
   Review TextMate separately and update the shared role fixtures.
5. Build, test and compare a clean upstream checkout. The corpus script
   expects a pinned Git revision and tracked file count. Update those two
   values together when changing releases, after checking additions and
   removals. Update the CI checkout revision at the same time.
6. Commit the parser, scanner, generated files, Wasm and lock together.
   Point `editors/zed/extension.toml` at that commit in a later commit.
   Verify the pin, rebuild all packages and repeat the independent installs.
   The portable Zed archive carries the same parser in a local Git bundle.
7. Include the version, artifact names, commands run and any remaining host
   or grammar differences in the review. Retain upstream notices in the
   source and assembled packages.

For the current revision, use a clean Blood checkout outside this repository.

```sh
git clone --filter=blob:none https://github.com/anomalyco/blood.git ../blood-0.0.28
git -C ../blood-0.0.28 checkout --detach c3b7430d145ebedb7248e0b92a86780d14c8c211
npm run test:corpus -- ../blood-0.0.28 --sample
npm run test:corpus -- ../blood-0.0.28
```

The sample uses every hundredth tracked source. The full run checks all
tracked Blood sources. See [verification](docs/verification.md) for the
scope of the comparison.

Blood 0.0.28 remains the required compatibility baseline. The optional
Blood 0.0.30 check uses a separate, exact checkout and does not change the
minimum supported release or confer compiler compatibility.

```sh
git clone --filter=blob:none --branch v0.0.30 https://github.com/anomalyco/blood.git ../blood-0.0.30
git -C ../blood-0.0.30 checkout --detach c28f09053cb2fdabfd3bd6ee6aa8222ad3614309
npm run test:corpus -- ../blood-0.0.30 --blood-version=0.0.30 --sample
npm run test:corpus -- ../blood-0.0.30 --blood-version=0.0.30
```

Both corpora reject a revision or tracked file-count mismatch. The optional
CI workflow-dispatch input `compatibility_corpus` runs the full 0.0.30 corpus
alongside the unchanged 0.0.28 gate.

To reproduce the compiler-side numeric and raw-identifier checks using your
own local release binaries (no toolchain download or existing store writes):

```sh
npm run test:compiler -- /path/to/blood-0.0.28
npm run test:compiler -- /path/to/blood-0.0.30 --blood-version=0.0.30
```

Each command runs isolated offline packages, requiring ten syntax refusals
with version-appropriate diagnostic text and seven accepted examples.
