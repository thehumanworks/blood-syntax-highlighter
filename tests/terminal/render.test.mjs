import assert from "node:assert/strict"
import test from "node:test"
import { renderAnsi } from "../../dist/js/index.js"
import { safeText } from "../../spec/terminal.mjs"

function one(source, scope = "keyword") {
  return {
    source,
    tokens: source.length ? [{ start: 0, end: source.length, scope }] : [],
    hasErrors: false,
  }
}

function compare(result) {
  const expected = safeText(result.source)
  assert.equal(renderAnsi(result, { color: false }), expected)
  const ansi = renderAnsi(result)
  let active = false
  assert.doesNotMatch(ansi, /\r(?!\n)/)
  const text = ansi.replace(/\x1b\[(0|3[1-6]|9[015])m|\r?\n|\x1b/g, (part, code) => {
    if (code === undefined) {
      assert.notEqual(part, "\x1b")
      assert.equal(active, false, "style leaked across a line ending")
      return part
    }
    assert.equal(active, code === "0", "unbalanced SGR")
    active = !active
    return ""
  })
  assert.equal(active, false, "style leaked past EOF")
  assert.equal(text, expected)
}

test("quote controls in source even in plain output", () => {
  const input = one("\x1b]0;title\x07\0\x7f\u009b31m\u061c\u2028\u2029\u2069\r\t")
  const expected = "\\x1b]0;title\\x07\\0\\x7f\\u{009b}31m\\u{061c}\\u{2028}\\u{2029}\\u{2069}\\r\t"
  assert.equal(renderAnsi(input), "\x1b[35m" + expected + "\x1b[0m")
  assert.equal(renderAnsi(input, { color: false }), expected)
})

test("close styles before line endings, including pairs split across tokens", () => {
  const input = one("abc\r\n\nxyz\n", "string")
  const expected = "\x1b[32mabc\x1b[0m\r\n\n\x1b[32mxyz\x1b[0m\n"
  assert.equal(renderAnsi(input), expected)
  input.tokens = [
    { start: 0, end: 4, scope: "string" },
    { start: 4, end: input.source.length, scope: "string" },
  ]
  assert.equal(renderAnsi(input), expected)
  compare(one(""))
  compare(one("\r\r\n\r", null))
})

test("check every Unicode scalar against the independent quoting oracle", () => {
  for (let first = 0; first <= 0x10ffff; first += 8192) {
    let source = ""
    for (let cp = first; cp < first + 8192; ++cp) {
      if (cp < 0xd800 || cp > 0xdfff) source += String.fromCodePoint(cp)
    }
    compare(one(source, "comment"))
  }
})

test("randomized token boundaries preserve safe text and color state", () => {
  const atoms = [
    "x",
    "é",
    "👩‍🔬",
    "𐀀",
    "\uFEFF",
    "\u2069",
    "\u009b",
    "\x1b[0m",
    "\t",
    "\r",
    "\n",
    "\0",
  ]
  const roles = [null, "variable", "keyword", "number", "string", "comment", "string.escape"]
  let state = 1234
  const pick = (choices) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return choices[state % choices.length]
  }
  for (let i = 0; i < 1000; i++) {
    const input = one("")
    for (let j = 0; j < 32; j++) {
      const start = input.source.length
      input.source += pick(atoms)
      input.tokens.push({ start, end: input.source.length, scope: pick(roles) })
    }
    compare(input)
  }
})

test("reject untrusted or malformed token partitions in both modes", () => {
  const result = one("x🌕")
  for (const token of [
    { start: 0, end: 2, scope: null },
    { start: 1, end: 3, scope: null },
    { start: 0, end: 3, scope: "35m\x1b]0;fake\x07" },
    { start: 0, end: 3, scope: "__proto__" },
  ]) {
    for (const color of [true, false]) {
      assert.throws(() => renderAnsi({ ...result, tokens: [token] }, { color }))
    }
  }
})
