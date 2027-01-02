# Architecture and evidence

## One parser for four targets

Blood's [authoring grammar](https://github.com/anomalyco/blood/tree/c3b7430d145ebedb7248e0b92a86780d14c8c211/editors/tree-sitter)
and scanner were originally adapted at 0.0.28 and are unchanged upstream in
0.0.30, now the primary language baseline. At evaluation time the public
`anomalyco/tree-sitter-blood` mirror at
`53868306130cb4039580b2d12bf9d57684f93ab8` had an older external token set.
The generated C parser belongs alongside the scanner and its generation inputs.
That lets native hosts build the same grammar without installing a generator.

| Host    | Parser                            | Styling                              | Distribution                                   |
| ------- | --------------------------------- | ------------------------------------ | ---------------------------------------------- |
| Browser | Tree-sitter Wasm                  | HTML spans and CSS or raw tokens     | Static ESM directory or npm tarball            |
| Shell   | Same Wasm and token API           | ANSI SGR or safe plain text          | npm executable accepting a file or stdin       |
| Neovim  | Native Tree-sitter                | Editor captures and highlight groups | Platform-specific runtime plugin               |
| Zed     | Zed compiles the C source to Wasm | Projected query capture names        | Pinned extension and standalone source archive |
| Cursor  | Built-in TextMate engine          | `source.blood` scopes                | Declarative VSIX                               |

The canonical highlights query lives in `queries/highlights.scm`. Generated
copies preserve pattern order. Zed uses a small name mapping to match its
theme vocabulary. Derive role captures from named grammar fields or siblings.
Prefer leaf captures so a string does not mask its interpolated expressions.
See [Tree-sitter's query model](https://tree-sitter.github.io/tree-sitter/3-syntax-highlighting.html)
and [Zed language extensions](https://zed.dev/docs/extensions/languages).

[Tree-sitter's Wasm build](https://tree-sitter.github.io/tree-sitter/cli/build.html)
allows the npm package to run on a clean machine without a native toolchain.
It costs more in startup and memory than a hand-written JavaScript scanner.
A second scanner would need to follow Blood's contextual words, comment and
newline guards, string modes, generic comparisons and tag syntax. WebAssembly
also needs an appropriate browser content policy. A pure TextMate core would
cover lexical forms but lacks the same syntactic context for expression and
declaration roles. The browser adapter and terminal renderer share one source
partition so they have identical token boundaries.

## Blood Dark

The [Blood homepage](https://blood-lang.org/) and its
[stylesheet](https://blood-lang.org/assets/Home.9035b995e687.css) supplied
the dark colors on 2026-12-31. The regular code samples use one crimson for
keywords, including `true` and `false`. A red background with black lettering
appears on explicit annotations. Making it part of the boolean rule would
emphasize every occurrence, including ordinary conditions.

| Role                                       | Color     | Example                       |
| ------------------------------------------ | --------- | ----------------------------- |
| Background                                 | `#0a0a0a` | Code block                    |
| Keywords and booleans                      | `#dc1f3a` | `fn`, `mut`, `match`, `false` |
| Namespaces, names and fields               | `#e3e1dd` | `v`, `locked`                 |
| Types, constants and variants              | `#a8a195` | `u64`, `Vault`, `Deposit`     |
| Functions, calls and attributes            | `#ffffff` | `apply`, `to_u64`             |
| Numbers and strings                        | `#d1bc8c` | `0`, `"initial"`              |
| Punctuation, operators and italic comments | `#686868` | `=>`, `// note`               |

[One palette](../scripts/palette.mjs) maps all 27 query roles to those
colors. The CSS, terminal, Neovim groups and Zed theme use that mapping. Cursor maps
its own TextMate selectors and semantic token types to the same colors.
The palette is a rendering choice. Token boundaries, source bytes, public
scope names and parser inputs stay independent of the theme. TextMate,
Tree-sitter and semantic token providers may classify particular names
differently, for example a constant reference without its declaration.

The browser's light and increased-contrast variants adapt the palette for
readability. The two RGB terminal modes share the browser's standard
foregrounds. The 16-color fallback leaves neutral names in the terminal's
default foreground to keep functions readable on a white background.
Neovim preserves the user's background and existing Blood
highlights. Zed and Cursor expose optional window-wide themes. A theme does
not switch itself on during installation.

## Why Cursor has a separate grammar

A static [TextMate extension](https://code.visualstudio.com/api/language-extensions/syntax-highlight-guide)
uses the editor's native incremental tokenizer, including in themes that disable
semantic highlighting. A Wasm semantic token provider would require client-side
scheduling and stale edit handling. It would also compete with other
[document semantic token providers](https://code.visualstudio.com/api/references/vscode-api#languages.registerDocumentSemanticTokensProvider).
The VSIX therefore contributes language configuration and a lexical grammar,
leaving semantic overlays to the user's language server. Cross-engine samples
check common lexical categories without equating TextMate stacks with exact
syntax roles. Contextual and incomplete constructs can differ.

## Counterexamples that shaped the design

- The unchanged 0.0.28 authoring grammar generated by Tree-sitter 0.26.11
  produced errors in 32 of 6,800 tracked Blood files. Twenty-seven contained
  U+017F or U+212A in comments. A small reproduction isolated a character-class
  exclusion in the generated lexer. Four files used the Migration data format.
  One wrapped a block in a catch expression. A scratch grammar with targeted
  fixes parsed the full corpus. The compiler remains the syntax authority.
- Bare CR could let a line comment swallow the next declaration. Untouched
  TextMate rules could color a following function as part of a tagged block
  string after an odd number of double quotes. Both need regression coverage.
- In a Web Tree-sitter 0.26.11 probe, two concurrent initializations sometimes
  failed with an incompatible language version. A canceled parse left the
  parser ready to resume the old source. Cache the initialization promise and
  reset or discard interrupted parsers. Treat partial query results as failure.
- Node indices in the Web binding counted UTF-16 units, while integer query
  range options used twice those values. Query the whole tree. Slice the
  original string by the node indices, never by bytes or physical line offsets.
- Native hosts resolve overlapping captures according to their own theme and
  cursor rules. In a dotted declaration, the function name is the only segment
  without a later direct dot sibling. A single combined predecessor pattern missed the third
  segment of a path. Check concrete rendered roles as well as raw captures.

The [executable specification](../spec/README.md) states the precise token,
rendering and verification contracts. Parser coverage and editor behavior are
empirical checks. The arithmetic proof covers only the indicated induction steps.
