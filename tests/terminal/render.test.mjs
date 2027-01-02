import assert from "node:assert/strict"
import test from "node:test"
import { renderAnsi, scopes } from "../../dist/js/index.js"
import { LIGHT_THEME, THEME } from "../../dist/js/generated.js"
import { jsonText } from "../../dist/js/terminal.js"
import { safeText, styles } from "../../spec/terminal.mjs"

function one(source, scope = "keyword") {
  return {
    source,
    tokens: source.length ? [{ start: 0, end: source.length, scope }] : [],
    hasErrors: false,
  }
}

function compare(result) {
  const expected = safeText(result.source)
  for (const palette of ["ansi16", "truecolor", "light"]) {
    assert.equal(renderAnsi(result, { color: false, palette }), expected)
    checkStyles(renderAnsi(result, { palette }), expected)
  }
}

function checkStyles(ansi, expected) {
  let active = false
  assert.doesNotMatch(ansi, /\r(?!\n)/)
  const text = ansi.replace(/\x1b\[([\d;]+)m|\r?\n|\x1b/g, (part, code) => {
    if (code === undefined) {
      assert.notEqual(part, "\x1b")
      assert.equal(active, false, "style leaked across a line ending")
      return part
    }
    assert.ok(styles.some((style) => String(style) === code))
    assert.equal(active, code === "0", "unbalanced SGR")
    active = !active
    return ""
  })
  assert.equal(active, false, "style leaked past EOF")
  assert.equal(text, expected)
}

test("every scope uses its dark and light RGB foregrounds and its 16-color fallback", () => {
  const colors = new Map([
    ["#dc1f3a", ["31", "220;31;58", "#dc1f3a", "220;31;58"]],
    ["#e3e1dd", ["", "227;225;221", "#292725", "41;39;37"]],
    ["#a8a195", ["", "168;161;149", "#685f52", "104;95;82"]],
    ["#ffffff", ["", "255;255;255", "#0a0a0a", "10;10;10"]],
    ["#d1bc8c", ["33", "209;188;140", "#765a21", "118;90;33"]],
    ["#686868", ["90", "104;104;104", "#686868", "104;104;104"]],
  ])
  assert.deepEqual(new Set(Object.values(THEME)), new Set(colors.keys()))
  for (const scope of scopes) {
    const input = one("x", scope)
    const [code, rgb, lightHex, light] = colors.get(THEME[scope])
    assert.equal(LIGHT_THEME[scope], lightHex, scope)
    const fallback = code ? `\x1b[${code}mx\x1b[0m` : "x"
    assert.equal(renderAnsi(input), fallback, scope)
    assert.equal(renderAnsi(input, { palette: "ansi16" }), fallback, scope)
    assert.equal(renderAnsi(input, { palette: "truecolor" }), `\x1b[38;2;${rgb}mx\x1b[0m`, scope)
    assert.equal(renderAnsi(input, { palette: "light" }), `\x1b[38;2;${light}mx\x1b[0m`, scope)
    compare(input)
  }
  assert.equal(renderAnsi(one("true", "boolean")), "\x1b[31mtrue\x1b[0m")
  assert.throws(() => renderAnsi(one("x"), { palette: "truecolor\x1b[2J" }))
})

test("quote controls in source even in plain output", () => {
  const input = one("\x1b]0;title\x07\0\x7f\u009b31m\u061c\u2028\u2029\u2069\r\t")
  const expected = "\\x1b]0;title\\x07\\0\\x7f\\u{009b}31m\\u{061c}\\u{2028}\\u{2029}\\u{2069}\\r\t"
  assert.equal(renderAnsi(input), "\x1b[31m" + expected + "\x1b[0m")
  assert.equal(
    renderAnsi(input, { palette: "truecolor" }),
    "\x1b[38;2;220;31;58m" + expected + "\x1b[0m",
  )
  assert.equal(renderAnsi(input, { color: false }), expected)
})

test("close styles before line endings, including pairs split across tokens", () => {
  const input = one("abc\r\n\nxyz\n", "string")
  const expected = "\x1b[33mabc\x1b[0m\r\n\n\x1b[33mxyz\x1b[0m\n"
  assert.equal(renderAnsi(input), expected)
  compare(input)
  input.tokens = [
    { start: 0, end: 4, scope: "string" },
    { start: 4, end: input.source.length, scope: "string" },
  ]
  assert.equal(renderAnsi(input), expected)
  compare(input)
  compare(one(""))
  compare(one("\r\r\n\r", null))
})

test("check every Unicode scalar against the quoting oracle and JSON round-trip", () => {
  for (let first = 0; first <= 0x10ffff; first += 8192) {
    let source = ""
    for (let cp = first; cp < first + 8192; ++cp) {
      if (cp < 0xd800 || cp > 0xdfff) source += String.fromCodePoint(cp)
    }
    const result = one(source, "comment")
    compare(result)
    const json = jsonText(result)
    assert.doesNotMatch(json, /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u)
    assert.deepEqual(JSON.parse(json), result)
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

test("reject untrusted or malformed token partitions in all modes", () => {
  const result = one("x🌕")
  for (const token of [
    { start: 0, end: 2, scope: null },
    { start: 1, end: 3, scope: null },
    { start: 0, end: 3, scope: "35m\x1b]0;fake\x07" },
    { start: 0, end: 3, scope: "__proto__" },
  ]) {
    assert.throws(() => jsonText({ ...result, tokens: [token] }))
    for (const color of [true, false]) {
      for (const palette of ["ansi16", "truecolor", "light"]) {
        assert.throws(() => renderAnsi({ ...result, tokens: [token] }, { color, palette }))
      }
    }
  }
})
