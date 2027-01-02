# Highlight Blood in a terminal

`blood-highlight` reads a file or a pipeline and writes a preview to standard output.
It works in POSIX shells, Bash and Zsh on Linux and macOS. It uses the same
Tree-sitter grammar, Wasm runtime and query as the browser package. No Blood
compiler, editor plug-in or shell initialization script is needed.

## Install

Use Node.js 22.18 or 24 and npm. From the repository root, build a local
tarball and install its command under your home directory.

```sh
npm ci
npm pack
npm install --global --prefix "$HOME/.local" ./thehumanworks-blood-syntax-highlighter-0.1.1.tgz
export PATH="$HOME/.local/bin:$PATH"
blood-highlight --version
```

If you already have the tarball, start at the install command with its path.
The PATH change above affects the current shell. npm's
[bin entry](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#bin)
installs an executable with a Node shebang. To try it directly from a built
checkout, use `node dist/js/cli.js` in place of `blood-highlight`.

## Read source

```sh
printf '%s\n' 'pub fn twice(n: i64) -> i64 { n * 2 }' > demo.blood
blood-highlight demo.blood
blood-highlight < demo.blood
printf '%s\n' 'pub fn answer() -> i64 { 42 }' | blood-highlight -
blood-highlight --color=always demo.blood | less -R
```

The last command forces color through a pipe.
[`less -R`](https://man7.org/linux/man-pages/man1/less.1.html)
can display the ANSI color sequences. Each physical line starts and ends
with the renderer's color cleared.

Pass one regular file, with any extension. Use `--` before a filename that
starts with a dash, for example `blood-highlight -- -draft.blood`. Use
`./-` to open a file literally named `-`. An omitted filename or `-` reads
stdin to EOF. Redirect a named pipe to stdin to read from it.

Node can decode invalid filename bytes as the Unicode replacement character
(U+FFFD), which could select a different file. The CLI rejects paths containing
U+FFFD, including literal occurrences. Open those files in the shell with
`blood-highlight < "$file"` to pass the contents through stdin.

## Get source ranges in a script

Use `--format=json` for one machine-readable result, including on a terminal.
Color and palette settings apply only to `--format=ansi` (the default).
The last format flag wins. Install the same artifact; no compiler, language
server, JavaScript import or extra service is needed.

```sh
printf '42' | blood-highlight --format=json
```

```json
{ "source": "42", "tokens": [{ "start": 0, "end": 2, "scope": "number" }], "hasErrors": false }
```

The output is exactly one JSON object followed by a newline. `source` is the
original decoded text, including BOM, CRLF and embedded NUL. `tokens` is an
ordered, contiguous partition of that text. Each `start` and exclusive `end`
is a UTF-16 code-unit offset, not a byte offset, code-point index or display
column. For example, an emoji can occupy two UTF-16 units. `scope` is one of
the [public lexical roles](queries.md), or `null` for an unstyled gap.
`hasErrors` identifies parser recovery, not a Blood compiler diagnostic or
semantic token. JSON output succeeds on incomplete syntax and fails with
no result on encoding, size, density, query or timeout errors.

The JSON encoding can be larger than its input, especially with many small
tokens. Stream it to a file or allow a bounded output buffer of at least
71 MiB for the current 1,048,576-unit input limit and scope vocabulary.
This conservative upper bound includes six UTF-8 bytes per source unit,
at most one nonempty token per unit and the JSON framing. Parser work
limits can reject a document well before this bound.

JSON escapes terminal control and bidirectional characters without altering
the values after decoding. **Do not print the decoded source directly to a
terminal** when it came from an untrusted file. Use the default ANSI renderer
or your application's own control-safe display.

## Choose when to use color

`--color=auto` is the default. Use `--color=always` to force ANSI output
or `--color=never` to disable it. A space can replace the equals sign.
`--no-color` means `--color=never`. The last color flag wins.

Auto follows [Blood's Unix color policy](https://github.com/anomalyco/blood/blob/c28f09053cb2fdabfd3bd6ee6aa8222ad3614309/std/sys/color.blood).
Apply the first matching rule.

| Condition                                                                                 | Color |
| ----------------------------------------------------------------------------------------- | ----- |
| [`NO_COLOR`](https://no-color.org/) is nonempty, even `0`                                 | Off   |
| `FORCE_COLOR` or `CLICOLOR_FORCE` is nonempty and differs from `0`                        | On    |
| `CLICOLOR=0` or `TERM=dumb`                                                               | Off   |
| Standard output [is a terminal](https://nodejs.org/api/process.html#a-note-on-process-io) | On    |
| Otherwise                                                                                 | Off   |

## Choose a palette

On a 24-bit terminal, use `--palette=truecolor` for the [Blood website](https://blood-lang.org/)
colors on a dark background. **Use `--palette=light` on a white or light background**
so function names and types stay visible. Use `--palette=ansi16` for the terminal's
own colors. All three palettes leave the background alone.

```sh
blood-highlight --palette=truecolor demo.blood
blood-highlight --palette=light demo.blood
blood-highlight --palette=ansi16 demo.blood
blood-highlight --color=always --palette=truecolor demo.blood | less -R
```

The default `--palette=auto` selects truecolor if `COLORTERM` is `truecolor`
or `24bit` (case insensitive) and `ansi16` otherwise. It does not detect
the background, so select `light` explicitly. You can also write
`--palette truecolor`. The last palette flag wins. Selecting a palette never
turns color on by itself, so pipes and `--no-color` still follow the rules above.

| Role                                     | Truecolor | Light     | ANSI 16            |
| ---------------------------------------- | --------- | --------- | ------------------ |
| Keywords and booleans                    | `#dc1f3a` | `#dc1f3a` | Red                |
| Variables, modules and properties        | `#e3e1dd` | `#292725` | Default foreground |
| Types and constants                      | `#a8a195` | `#685f52` | Default foreground |
| Functions, calls and attributes          | `#ffffff` | `#0a0a0a` | Default foreground |
| Strings, characters and numbers          | `#d1bc8c` | `#765a21` | Yellow             |
| Comments, operators and most punctuation | `#686868` | `#686868` | Bright black       |

## Use the renderer from Node.js

Install the same tarball locally in your application with
`npm install ./thehumanworks-blood-syntax-highlighter-0.1.1.tgz`. Run this example as an ES module.

```js
import { highlight, renderAnsi } from "@thehumanworks/blood-syntax-highlighter"

const result = await highlight("pub fn answer() -> i64 { 42 }\n")
process.stdout.write(renderAnsi(result, { color: !!process.stdout.isTTY, palette: "truecolor" }))
```

The library defaults to `{ color: true, palette: "ansi16" }`. Pass
`{ palette: "truecolor" }` for dark backgrounds, `{ palette: "light" }` for
light backgrounds or `{ color: false }` for plain text.
Only the CLI reads environment variables and accepts `auto`.
The renderer checks the token partition and accepts only known scopes.

## Output and failures

Input must be valid UTF-8. The decoder preserves an initial BOM. Parsing
buffers the input and allows at most 1,048,576 UTF-16 code units. Large or
complex programs can also reach the parser's work limits. Syntax recovery
still produces output. The library exposes `result.hasErrors`.

The preview preserves tabs, LF, CRLF and a missing final newline. Other C0
controls, DEL, C1, Unicode line and paragraph separators and bidirectional
controls become visible escapes, even in plain mode. For example, ESC appears
as `\x1b`, a lone CR as `\r` and a right-to-left override as `\u{202e}`.
Diagnostics also escape tabs and line breaks. This targets UTF-8 terminals.
Ordinary right-to-left text and similar-looking glyphs can still affect what
you see. Use `result.source` for an exact copy of the input. Never redirect
a preview over its source file.

| Exit | Meaning                                                                                |
| ---- | -------------------------------------------------------------------------------------- |
| 0    | Success, including syntax recovery, help, version or a downstream reader closing early |
| 1    | Read, encoding, size, highlighting or output error                                     |
| 2    | Invalid command-line arguments                                                         |

Diagnostics go to stderr. Run `blood-highlight --help` for a short usage summary.

## Verify a build

From a built checkout, run the checks below. The PTY check uses Python 3's
standard library. The smoke test installs the npm tarball into a temporary
directory and runs the installed command by name in `sh` and in each available
Bash and Zsh. Pass a tarball path to test a specific artifact.

```sh
node spec/terminal.mjs
node --test --test-concurrency=1 tests/terminal/*.test.mjs
node tests/terminal/smoke.mjs
```

The independent model enumerates Unicode scalar values and checks CR and LF
handling over triples of representative characters. It explores reachable
style and CRLF states, checking each output against a terminal monitor. It
assumes valid token boundaries and checks all three foreground palettes. Differential
tests exercise each palette with every scalar and randomized token cuts.
