# Verification for Blood 0.0.30

The historical 0.1.0 and 0.1.1 measurements below use the [pinned upstream checkout](https://github.com/anomalyco/blood/tree/c3b7430d145ebedb7248e0b92a86780d14c8c211)
and the [parser revision](https://github.com/thehumanworks/blood-syntax-highlighter/commit/2f43b34b7905b0266e0ec9bcb8b382b0823e2658).
See [Contributing](../CONTRIBUTING.md) for reproduction commands. The
[workflow](../.github/workflows/verify.yml) now runs the local fixtures,
the pinned 0.0.30 compiler witness and the full 7,022-file 0.0.30 upstream
corpus on Linux. The full 0.0.28 legacy corpus is available on dispatch. Both
the Linux and macOS jobs assemble and install the packages. The
[initial CI run](https://github.com/thehumanworks/blood-syntax-highlighter/actions/runs/52987544270)
passed on both runners.

## Unreleased readiness checks (2027-01-02)

The [regenerated grammar and scanner](https://github.com/thehumanworks/blood-syntax-highlighter/commit/35d2e8da49ca6d6c019ce01da795eed5c35a1248)
and [Zed pin](https://github.com/thehumanworks/blood-syntax-highlighter/commit/5b0e6042ed9e3a932335c6d9808bc42101fba819)
were checked locally on macOS 27.4 arm64 with Node 24.24.0. Blood 0.0.30
is the required baseline. The 0.0.28 corpus and compiler remain available
for explicit legacy checks. The highlighter itself does not run a compiler.

### Source and lexical agreement

Both complete, exact upstream source checkouts passed the source-partition,
parser-recovery, TextMate-closure and category-at-token-start comparisons.
Scripts, revision pins and reproduction commands are in [Contributing](../CONTRIBUTING.md).

| Blood            | Files | UTF-8 bytes | Tree-sitter spans | TextMate spans | Compared category starts | Time  |
| ---------------- | ----- | ----------- | ----------------- | -------------- | ------------------------ | ----- |
| 0.0.28 (legacy)  | 6,800 | 236,914,383 | 71,541,241        | 70,924,614     | 9,336,969                | 256 s |
| 0.0.30 (primary) | 7,022 | 244,633,342 | 73,695,067        | 73,062,249     | 9,607,577                | 266 s |

Each run reported zero unexpected parse errors, unstyled non-whitespace gaps,
open TextMate frames and checked category disagreements. The category census
covers comment, keyword, boolean, number and operator starts, not all
semantic roles. The exact source partition and closed lexical stack are checked
independently. These are source and highlighting checks, not type checking or
proof that arbitrary programs compile.

The two-span drop in the 0.0.30 TextMate corpus is a correction to
`fn r#type.sum(p: i32) -> i32 { p }` in the upstream
`editors/tree-sitter/test/highlight/functions.blood` fixture. The old tokenizer
classified `r` as a function, `#` as unstyled and `type` as a keyword. The
new tokenizer treats the complete `r#type` as a variable and `sum` as the
function, matching the upstream fixture assertions and Tree-sitter. A
focused cross-engine regression now protects this exact case and related
escaped names. A separate differential replay loaded the old TextMate
grammar from commit `1a9eda8` and the current grammar into independent
Oniguruma registries, comparing every ordered span boundary and full scope
stack in all 7,022 files. Exactly this one fixture changed. The other 7,021
files had identical scopes and ranges; no file emitted an `invalid.*` scope.

The compiler witness checked ten rejected numeric/raw-identifier spellings and
seven accepted examples against each of the installed Blood 0.0.28 (`#43475fb3`)
and 0.0.30 (`#76630ce8`) compilers using isolated offline packages. All 34
checks met expectations. The invalid radix and raw identifier diagnostic
wording changed in 0.0.30. Both compilers reject the malformed numeric words
that previously could appear as multiple valid-looking numbers or identifiers.

The [independent numeric shape model](../spec/numeric.mjs) enumerates 10,910
radix, fraction, exponent and suffix combinations. Both actual tokenizers match
its lexical-shape decisions, including invalid-prefix rejection. Concrete tests
also cover comment and string shielding, nested interpolation, raw names,
repair after editing and a 65 KiB malformed numeric word. Integer magnitude,
float rounding, ownership and type validity remain compiler responsibilities.

### Runtime, packages and resource checks

- 63 Node test groups, 90 Tree-sitter grammar cases and 32 native highlighting
  assertions passed. The generated parser and Wasm rebuild reproducibly.
- All seven existing Z3 obligations and finite runtime, partition, terminal,
  lexical, query and TextMate models passed. The ASan/UBSan scanner harness
  completed 3,539,865 calls across all 35 external scanner modes.
- `npm run package` and `npm run smoke` passed an offline npm installation,
  TypeScript consumer, JSON/ANSI CLI under sh, Bash and Zsh, packaged VSIX
  tokenization and native Neovim 0.11.6. The same native archive passed
  Neovim 0.13.0. Zed's bundled source and local checkout matched the pinned C
  sources. The desktop Cursor, VS Code and Zed GUI sessions were not exercised
  on this host. Linux hosted verification additionally uses the Zed registry CLI.
- Chromium 161.0.8219.4, Firefox 162.0.1 and WebKit 27.2 exercised the packaged
  demo, including recovery from malformed numeric words and its repair after
  an edit.
- `nix flake check --no-update-lock-file` passed all checks applicable to
  Apple Silicon, including the installed JSON command, Home Manager Neovim,
  formatting and editor file projections. It does not constitute a local
  evaluation of Linux or Intel Mac builds.
- The JSON renderer round-tripped all 1,112,064 Unicode scalars without
  unescaped terminal hazards. A 2,340,017-byte UTF-8 input (940,017 UTF-16 units)
  produced 240,014 spans and a 15,198,576-byte JSON result. The exact source
  and contiguous token partition passed validation. The conservative output
  bound is documented in the [terminal guide](terminal.md).

The input SHA-256 digests identify the exact parser and tokenizer tested:

```text
d6c80270ff99a7e4c0994c512e1f244d9d64cccd05da5eac03d505ab5b2fcf2b  tree-sitter-blood.wasm
32399f468cafcdf827ce69213574a26114c1d89f07cdd7318a6c6c3e964066b4  queries/highlights.scm
c7624389ebcddc7063af0ec12876877fd3792ef45b9c9387bd507d249b3497c4  editors/cursor/blood.tmLanguage.json
```

The Wasm module grew from 3,440,421 to 3,462,172 bytes. In one interleaved,
warm A/B run, using the previous and regenerated Wasm with the same queries and
API, the 81,013-byte valid numeric sample took 27.498 ms and 27.499 ms median
respectively (15 runs per version). The 65,563-byte malformed radix sample
took 1.186 ms and 1.275 ms (31 runs) and now reported recovery. The 138,500-byte
repeated points example took 47.987 ms and 49.237 ms (15 runs). These observations
were made under concurrent machine load, not a universal latency guarantee.

`npm audit --omit=dev` reported no production dependency advisories. The full
build dependency audit still reports two moderate entries for the existing
`@vscode/vsce`/`minimatch` dependency chain. The VSIX has no runtime dependencies;
this change does not upgrade the build dependency or claim to eliminate its
advisories.

## Blood Dark in 0.1.1

All 57 test groups passed on Linux x64 and macOS 27.4 arm64 with Node
24.24.0. The parser and TextMate grammar are unchanged. The highlight query
now anchors the first path segment so Neovim 0.11.6 retains every component
of `std.sys.Clock.Fixed`. The [query model](../spec/queries.mjs) checks
that rule on the finite sibling states. Both Web Tree-sitter query APIs
retained the ordered captures on 1,153 parseable inputs. Of 827 malformed
inputs, 193 recovered an additional property and none lost a capture.

### Colors on the screen

- The [browser checks](../tests/browser.mjs) assert the foregrounds, background,
  comment italics, light and dark settings and increased contrast. They compare
  all 27 scopes against the corresponding terminal escape sequences on both
  backgrounds. The standalone demo passed in Chromium on Linux and Chromium,
  Firefox and WebKit on the Mac Studio.
- An isolated XTerm 411 with direct color enabled displayed all six
  foreground colors on each reference background. With `NO_COLOR=1`, the
  same command used the terminal's normal foreground. The terminal model
  checked 15 states and 1,416 transitions, including RGB resets at CRLF.
- In Zed 1.33.0 on Linux, installing the language and theme left the original
  theme selected. Choosing Blood Dark reproduced the seven reference colors
  in the editor, including the background. The choice survived a restart.
- Cursor 3.37.9 installed the VSIX in isolated Linux and macOS profiles.
  The tokenizer shipped with Cursor reproduced the expected style on 50
  spans covering 195 UTF-16 positions. These tests do not observe Cursor's
  signed-in editor window.
- In a separate Linux VS Code 1.151.1 desktop test, selecting Blood Dark
  through the theme picker reproduced the background and 21 sampled token
  colors. The selection survived a restart. The first test exposed the
  editor's automatic rainbow brackets. With explicit theme colors for the
  six nesting levels, all six rendered grey and an unmatched closing brace
  rendered bright red. This check used the standard bracket setting.

### With a language server

A separate interoperability check loaded the packaged plugin in Neovim
0.11.6 and 0.13.0 on Linux and 0.13.0 on macOS. It compared rendered
foregrounds before and after attaching [Blood Language Server 0.1.1](https://github.com/thehumanworks/blood-language-server/commit/e659fa45fe090be24f7c31d27da6233b0f02843e)
over stdio. The server now reports the expression `self` as a keyword even
when it resolves to a type in a refinement. Six incremental edits between
`self` and a number restored the expected colors. The test also distinguished
`Self`, `r#self`, comments and strings.

The [homepage](https://blood-lang.org/) comparison used the event handler,
Vault, Month, file I/O, particle and SIMD examples on 2026-12-31. It excluded
whitespace and manually marked annotations. All 250 expected crimson
characters matched with no extra crimson, both with and without semantic
tokens. Across all colors, 1,979 of 2,120 positions matched before the
server attached and 2,072 matched afterward. The remaining differences
involved undeclared constants, operator characters, byte-string prefixes
and calls. These are measurements on six examples. They do not establish
universal agreement with the website or compare font rendering.

## Original 0.1.0 host checks

The original release checks used Node 24.24.0 on Linux x64 and macOS 27.4 arm64.
Both systems passed 50 Node test groups. The Linux run used a fresh clone
from GitHub. Tree-sitter CLI 0.26.11 passed 85 grammar cases and 32 highlight
assertions. WASI SDK 29 reproduced the 3,440,421-byte parser on both systems.

| Integration | Checks performed                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm         | Offline installation in a separate temporary directory with a new home and cache. Ran a consumer ES module, compiled a strict TypeScript consumer and resolved the installed executable.                                                                                                                                                                                                                                                                                              |
| Browser     | Served the standalone archive over HTTP at a nested URL under a restrictive content policy. Chromium 158 on Linux and Chromium 161, Firefox 162 and WebKit 27.2 on macOS exercised a module worker, live edits, delayed and unavailable workers, concurrent initialization, narrow viewports, HTML escaping and DOM text reconstruction.                                                                                                                                              |
| Shells      | Installed the local npm tarball in an isolated prefix. Tested `sh`, Bash and Zsh with file and pipe input, plus pseudo-terminal color selection, malformed UTF-8, output failures and control quoting.                                                                                                                                                                                                                                                                                |
| Neovim      | Loaded the plugin in clean user directories with 0.11.6 and 0.13.0 on Linux and 0.13.0 on macOS. Checked both suffixes, parser and query paths, manifests, edits, filetype changes and styled characters across all 27 roles.                                                                                                                                                                                                                                                         |
| Zed         | Compiled and loaded the extension with the Linux registry CLI and WASI SDK 25. Checked the local Git bundle and the real pinned GitHub checkout. The Linux desktop test used Zed 1.33.0 under Xvfb with an isolated profile and a simulated folder chooser. Checked install, both suffixes, restart, manifests, rendered role colors, outline, indentation, auto-pairing and edits. Literal NUL bytes inside comments kept their comment color and produced no phantom outline entry. |
| Cursor      | Installed and listed the VSIX in isolated Cursor CLI profiles with 3.37.9 and 2.6.22 on Linux, and 3.37.9 on macOS. Compared the installed grammar and configuration with their sources and replayed fixtures using TextMate and Oniguruma. Interactive Cursor inspection stopped at sign-in, so theme rendering in Cursor remains unverified.                                                                                                                                        |

The Zed desktop run and the three browser engines give direct evidence for
those tested configurations. A WebKit engine run does not cover every Safari
version. The macOS Zed checks covered the archive and local grammar checkout.

## Evidence and scope

The [specification](../spec/README.md) distinguishes arithmetic proof
obligations, finite models and actual runtime tests.

- Seven Z3 checks found no counterexample to the local sweep obligations.
  The production partitioner matched the pointwise oracle on 34,911
  small nested or disjoint capture families and rejected 3,600 crossing
  families. Two negative controls in the runtime model exposed stale state.
- The [lexical harness](../spec/lexical.md) checked every Unicode scalar
  plus a distinct EOF transition. It caught the original CR and Unicode
  exclusions and a prior embedded-NUL error. With AddressSanitizer and
  UndefinedBehaviorSanitizer, 3,539,865 scanner calls exercised all 35
  external token masks.
- The terminal oracle classified all 1,112,064 Unicode scalars and 512
  CRLF boundary triples. Renderer tests separately covered real styling,
  color resets and arbitrary token cuts. Cursor tests exercised bounded
  delimiter states and concrete keyword and comment shielding.
- The 0.1.0 query optimization retained the ordered ranges and roles of the previous
  query in each engine on 97 upstream files and 1,737 generated edge cases.
  On the 2,048-deep stress cases, Wasm match CPU time fell from 802 to 150 ms
  for chained members and from 877 to 333 ms for nested interpolation.
  Ordinary-file timings were similar. On 30 of 724 malformed inputs the
  native and Web engines produced different capture counts under recovery.
  Each engine preserved its own results across the query change.

## Full source comparison

Version 0.1.1 passed all 6,800 tracked Blood files on the Mac Studio. The run processed
236,914,383 UTF-8 bytes in 223 seconds and peaked at 714,672 KiB process RSS.
It checked 71,541,241 Tree-sitter spans including gaps and 70,924,616
TextMate spans excluding line endings. There were zero unexpected parse
errors, unstyled non-whitespace gaps, open TextMate frames or disagreements
among the 9,336,969 category checks.

| Tree-sitter category | Matching TextMate starts |
| -------------------- | -----------------------: |
| Keyword              |                3,629,537 |
| Operator             |                3,355,284 |
| Number               |                1,793,005 |
| Comment              |                  327,375 |
| Boolean              |                  231,768 |

The 0.1.1 input SHA-256 digests identify the tested files.

```text
4512b596d3564347c18ed4e314034ae552f00002342e78189050d8ed1f211c32  tree-sitter-blood.wasm
32399f468cafcdf827ce69213574a26114c1d89f07cdd7318a6c6c3e964066b4  queries/highlights.scm
db3d7e91a26160c0131db2cae4d5ec19993abce6b06a0dcbc5ca6753febecf47  editors/cursor/blood.tmLanguage.json
```

This comparison observes the category at each Tree-sitter token's start
for comments, keywords, numbers, booleans and operators. The denominator
excludes whitespace, unclassified areas and other categories. The complete
source partition, valid offsets, lack of unstyled non-whitespace and closed
TextMate state at EOF are checked independently. A previous run identified
four disagreements on `for layer in`, `for service in` and `assert layer is`.
The regression tests protect these positions and the valid declarations
that use `in` or `is` as a name.

The [shared examples](../tests/compatibility.test.mjs) also compare
non-whitespace positions in strings, tags, attributes, punctuation and
identifiers. They record contextual exceptions explicitly. These checks
do not establish equivalence with the Blood compiler or promise the same
recovery for incomplete code. See the [grammar](grammar.md),
[query](queries.md) and [Cursor](cursor.md) limits.

## Measurements

`npm run benchmark` initializes one WebAssembly highlighter, warms it once
per input and measures full parse, matching and token assembly. Rendering
runs separately. The larger inputs repeat the 277-byte example to measure
syntax throughput. Repeated declarations are not type-checked. Times vary
with host load and runtime version.

| Sample                  | Input bytes | Runs | Linux x64 median | Mac Studio M3 Ultra median |
| ----------------------- | ----------: | ---: | ---------------: | -------------------------: |
| Points example          |         277 |  101 |          0.70 ms |                    0.14 ms |
| 100 copies              |      27,700 |   21 |         34.60 ms |                    8.93 ms |
| 500 copies              |     138,500 |    5 |        185.26 ms |                   48.62 ms |
| Unterminated raw string |       7,687 |   21 |          0.48 ms |                    0.15 ms |

One cold initialization took 247 ms on Linux and 68 ms on the Mac Studio.
Peak process RSS across the benchmark was 263,168 KiB and 313,152 KiB,
respectively. Both machines ran concurrent workloads.
These figures describe the test runs and do not set performance thresholds.

The interactive demo uses a worker because synchronous parsing can block
the UI thread. Budgets are cooperative and process RSS includes Node, the
Wasm runtime and allocated JavaScript objects.
