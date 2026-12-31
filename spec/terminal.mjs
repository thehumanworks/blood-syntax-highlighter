// Executable specification. Run with node spec/terminal.mjs.
// This module deliberately imports no renderer or parser code.
import assert from "node:assert/strict"
import { pathToFileURL } from "node:url"

function visible(c) {
  const n = c.codePointAt(0)
  if (c === "\t" || c === "\n") return c
  if (n === 0) return "\\0"
  if (n === 13) return "\\r"
  if (n < 32 || n === 127) return "\\x" + n.toString(16).padStart(2, "0")
  if (
    (128 <= n && n <= 159) ||
    n === 0x061c ||
    n === 0x200e ||
    n === 0x200f ||
    (0x2028 <= n && n <= 0x202e) ||
    (0x2066 <= n && n <= 0x2069)
  ) {
    return "\\u{" + n.toString(16).padStart(4, "0") + "}"
  }
  return c
}

// Plain text oracle for the differential tests. CR is pending until its
// successor is known, even when a token ends between the CR and the LF.
export function safeText(source) {
  let text = ""
  let cr = false
  for (const c of source) {
    if (cr) text += c === "\n" ? "\r" : visible("\r")
    cr = c === "\r"
    if (!cr) text += visible(c)
  }
  return cr ? text + visible("\r") : text
}

const hazard = /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u

function checkAlphabet() {
  let scalars = 0
  let escaped = 0
  for (let n = 0; n <= 0x10ffff; ++n) {
    if (0xd800 <= n && n <= 0xdfff) continue
    const c = String.fromCodePoint(n)
    const out = visible(c)
    ++scalars
    if (c === "\t" || c === "\n" || !hazard.test(c)) {
      assert.equal(out, c)
    } else {
      assert.match(out, /^\\(?:[0r]|x[0-9a-f]{2}|u\{[0-9a-f]{4}\})$/)
      ++escaped
    }
  }
  assert.equal(scalars, 0x110000 - 0x800)
  return { scalars, escaped }
}

// Product of the renderer model and a terminal monitor. The alphabet
// proof above permits replacing each non-newline scalar by a representative
// because visible() maps it to nonempty, ESC-free, line-free text.
// Include control, printable and non-BMP examples as a regression guard.
// Fixed foreground colors only. The RGB triples are independent of the
// generated theme, so drift in either the mapping or the encoding is visible.
export const styles = [
  0,
  31,
  33,
  90,
  "38;2;220;31;58",
  "38;2;227;225;221",
  "38;2;168;161;149",
  "38;2;255;255;255",
  "38;2;209;188;140",
  "38;2;104;104;104",
  "38;2;41;39;37",
  "38;2;104;95;82",
  "38;2;10;10;10",
  "38;2;118;90;33",
]
const ink = ["a", "\t", "\r", "\x1b", "\x9b", "\u202e", "🐾"]
const sgr = (style) => "\x1b[" + style + "m"

// Check the streaming oracle against direct lookahead on adjacent input
// classes, including CR at EOF, CR CR LF, and CR LF LF.
function checkLineEndings() {
  const symbols = [...ink, "\n"]
  let triples = 0
  for (const a of symbols) {
    for (const b of symbols) {
      for (const c of symbols) {
        const triple = [a, b, c]
        const expected = triple.map((s, i) =>
          s === "\r" && triple[i + 1] === "\n" ? "\r" : visible(s),
        )
        assert.equal(safeText(triple.join("")), expected.join(""))
        ++triples
      }
    }
  }
  return { triples }
}

// Consume one step of model output. The monitor rejects every escape
// except a palette change from neutral or a reset from a live style.
function observe(current, afterCr, output) {
  const start = /^\x1b\[(0|31|33|90|38;2;\d{1,3};\d{1,3};\d{1,3})m/
  let plain = ""
  while (output.length > 0) {
    if (afterCr) assert.ok(output.startsWith("\n"))
    const change = start.exec(output)
    if (change) {
      const next = styles.find((value) => String(value) === change[1])
      assert.notEqual(next, undefined)
      assert.notEqual(current === 0, next === 0)
      current = next
      output = output.slice(change[0].length)
    } else {
      const c = String.fromCodePoint(output.codePointAt(0))
      if (c === "\r" || c === "\n") assert.equal(current, 0)
      else if (c !== "\t") assert.equal(hazard.test(c), false)
      afterCr = c === "\r"
      plain += c
      output = output.slice(c.length)
    }
  }
  return { current, afterCr, plain }
}

function checkReachability() {
  for (const bad of [
    "37",
    "97",
    "48;2;220;31;58",
    "38;2;256;0;0",
    "38;2;1;2;3",
    "38;2;220;31;58;0",
  ]) {
    assert.throws(() => observe(0, false, sgr(bad)))
  }
  // Model state is the active style and whether the first half of an
  // atomic CRLF has been consumed. A token cut is allowed in either state.
  // The previous transition checked that the monitor agrees with both.
  const todo = [[0, false]]
  const seen = new Set()
  let edges = 0
  while (todo.length) {
    const [active, pending] = todo.pop()
    const key = active + "/" + pending
    if (seen.has(key)) continue
    seen.add(key)
    function step(output, expected, next, cr) {
      const observed = observe(active, pending, output)
      assert.deepEqual(observed, { current: next, afterCr: cr, plain: expected })
      todo.push([next, cr])
      ++edges
    }

    const reset = active ? sgr(0) : ""
    step(reset, "", 0, pending) // token cut, also the EOF rule when !pending
    step(reset + "\n", "\n", 0, false)
    if (pending) continue // only a cut or LF can follow a paired CR
    step(reset + "\r", "\r", 0, true)
    for (const next of styles) {
      const prefix = active === next ? "" : reset + (next ? sgr(next) : "")
      for (const c of ink) step(prefix + visible(c), safeText(c), next, false)
    }
  }
  assert.equal(seen.size, styles.length + 1)
  return { states: seen.size, edges }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log({ ...checkAlphabet(), ...checkLineEndings(), ...checkReachability() })
}
