// Compile only the generated lexical automaton and its mode tables. Skipping
// the LR tables keeps the correspondence check cheap on small runners.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const parser = readFileSync("src/parser.c", "utf8")
const sanitize = process.argv.includes("--sanitize")
const flags = sanitize
  ? [
      "-O1",
      "-g",
      "-DBLOOD_SANITIZE",
      "-fno-omit-frame-pointer",
      "-fsanitize=address,undefined",
      "-fno-sanitize-recover=all",
    ]
  : ["-O2"]

function section(start, end) {
  const a = parser.indexOf(start)
  const b = parser.indexOf(end, a)
  if (a < 0 || b < 0) throw new Error(`Check the generated parser format near ${start}`)
  return parser.slice(a, b + end.length)
}

const subset = [
  section("#define LANGUAGE_VERSION ", "\n\n"),
  section("enum ts_symbol_identifiers {", "\n};"),
  section("static bool ts_lex(", "\n}"),
  section("static const TSLexerMode ts_lex_modes", "\n};"),
  section("enum ts_external_scanner_symbol_identifiers {", "\n};"),
  section("static const bool ts_external_scanner_states[", "\n};"),
]

// Tree-sitter passes external symbols in declaration order. Check every
// scanner constant against the generated token ID before running the model.
const tokens = [...parser.matchAll(/^ {2}(ts_external_token_(_?\w+)) = \d+,$/gm)]
if (tokens.length === 0) throw new Error("No external token declarations found")
for (const [, symbol, name] of tokens) {
  const constant = name.replace(/^_/, "").toUpperCase()
  subset.push(`_Static_assert((int)${symbol} == (int)${constant}, "${constant}");`)
}
subset.push(`_Static_assert(EXTERNAL_TOKEN_COUNT == ${tokens.length}, "token count");`)
const dir = mkdtempSync(join(tmpdir(), "blood-lexical-"))
try {
  writeFileSync(join(dir, "automaton.h"), subset.join("\n"))
  const source = fileURLToPath(new URL("./lexical.c", import.meta.url))
  const exe = join(dir, "lexical")
  execFileSync(
    process.env.CC || "cc",
    ["-std=c11", ...flags, "-I", dir, "-I", "src", source, "-o", exe],
    { stdio: "inherit" },
  )
  execFileSync(exe, [], { stdio: "inherit" })
} finally {
  rmSync(dir, { recursive: true, force: true })
}
