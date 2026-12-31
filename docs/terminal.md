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
npm install --global --prefix "$HOME/.local" ./thehumanworks-blood-syntax-highlighter-0.1.0.tgz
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

## Choose when to use color

`--color=auto` is the default. Use `--color=always` to force ANSI output
or `--color=never` to disable it. A space can replace the equals sign.
`--no-color` means `--color=never`. The last color flag wins.

Auto follows [Blood's Unix color policy](https://github.com/anomalyco/blood/blob/c3b7430d145ebedb7248e0b92a86780d14c8c211/std/sys/color.blood).
Apply the first matching rule.

| Condition                                                                                 | Color |
| ----------------------------------------------------------------------------------------- | ----- |
| [`NO_COLOR`](https://no-color.org/) is nonempty, even `0`                                 | Off   |
| `FORCE_COLOR` or `CLICOLOR_FORCE` is nonempty and differs from `0`                        | On    |
| `CLICOLOR=0` or `TERM=dumb`                                                               | Off   |
| Standard output [is a terminal](https://nodejs.org/api/process.html#a-note-on-process-io) | On    |
| Otherwise                                                                                 | Off   |

The renderer uses your terminal's 16-color palette. Keywords are magenta,
strings green, function names blue, types yellow and numbers cyan. Variables
and grouping punctuation use your default foreground.

## Use the renderer from Node.js

Install the same tarball locally in your application with
`npm install ./thehumanworks-blood-syntax-highlighter-0.1.0.tgz`. Run this example as an ES module.

```js
import { highlight, renderAnsi } from "@thehumanworks/blood-syntax-highlighter"

const result = await highlight("pub fn answer() -> i64 { 42 }\n")
process.stdout.write(renderAnsi(result, { color: !!process.stdout.isTTY }))
```

The library defaults to color. The CLI applies the environment rules above.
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
assumes valid token boundaries and the specified color palette. Differential
tests exercise the actual renderer with every scalar and randomized token cuts.
