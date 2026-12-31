import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import {
  createHighlighter,
  highlight,
  renderHtml,
  renderAnsi,
  scopes,
  MAX_SOURCE_LENGTH,
  HighlightLimitError,
} from "../../dist/js/index.js"
import { partition } from "../../dist/js/partition.js"
import { cases, expected } from "../../spec/model.mjs"
import { safeText } from "../../spec/terminal.mjs"

function assertPartition(result, source) {
  assert.equal(result.source, source)
  let cursor = 0
  for (const token of result.tokens) {
    assert.equal(token.start, cursor)
    assert.ok(token.end > token.start && token.end <= source.length)
    assert.ok(source.slice(token.start, token.end).isWellFormed())
    assert.ok(token.scope === null || scopes.includes(token.scope))
    cursor = token.end
  }
  assert.equal(cursor, source.length)
  assert.equal(result.tokens.map((t) => source.slice(t.start, t.end)).join(""), source)
}

test("concurrent cold starts, one-shot calls and disposable parsers share a runtime", async () => {
  const [a, b, one] = await Promise.all([
    createHighlighter(),
    createHighlighter(),
    highlight("fn f() {}"),
  ])
  try {
    assert.deepEqual(a.highlight("fn f() {}"), one)
    a.dispose()
    a.dispose()
    assert.throws(() => a.highlight(""), /disposed/)
    assert.deepEqual(b.highlight("fn f() {}"), one)
    assert.deepEqual(await highlight(""), { source: "", tokens: [], hasErrors: false })
  } finally {
    a.dispose()
    b.dispose()
  }
})

test("the production interval sweep agrees with the independent pointwise model", () => {
  for (const { length, captures, crossing } of cases()) {
    const source = "x".repeat(length)
    if (crossing) {
      assert.throws(() => partition(source, captures), /crossing/)
    } else {
      const oracle = expected(length, captures)
      assert.deepEqual(partition(source, captures), oracle)
    }
  }
  for (const [start, end] of [
    [-1, 1],
    [0, 3],
    [1, 1],
    [0, 1],
    [2, 0],
    [0, NaN],
    [0, 0.5],
  ]) {
    assert.throws(
      () => partition("🩸", [{ start, end, scope: "variable", pattern: 1 }]),
      RangeError,
    )
  }
})

test("all public roles reach both renderers on the golden source", async () => {
  const { lines } = JSON.parse(readFileSync("tests/queries/roles.json", "utf8"))
  const source = lines.map((line) => line.map(([, text]) => text).join("")).join("\r\n")
  const result = await highlight(source)
  assertPartition(result, source)
  assert.equal(result.hasErrors, false)
  const nonempty = lines.flat().filter(([scope]) => scope)
  const actual = result.tokens
    .filter((t) => t.scope)
    .map((t) => [t.scope, source.slice(t.start, t.end)])
  assert.deepEqual(actual, nonempty)
  assert.deepEqual(new Set(nonempty.map(([name]) => name)), new Set(scopes))
  const html = renderHtml(result)
  const css = readFileSync("dist/js/theme.css", "utf8")
  for (const scope of scopes) {
    const name = "blood-" + scope.replaceAll(".", "-")
    assert.ok(html.includes('class="' + name + '"'), name)
    assert.ok(css.includes("." + name), name)
  }
  assert.equal(renderAnsi(result).replace(/\x1b\[\d+m/g, ""), source)
})

test("HTML escapes raw source and validates all externally supplied token boundaries", () => {
  const source = "\r\n\0 &lt; '\"<svg/onload=alert(1)> 🩸"
  const result = {
    source,
    tokens: [{ start: 0, end: source.length, scope: null }],
    hasErrors: true,
  }
  assert.equal(renderHtml(result), "&#13;\n� &amp;lt; &#39;&quot;&lt;svg/onload=alert(1)&gt; 🩸")
  for (const tokens of [
    [],
    [{ start: 0, end: source.length, scope: '"><script>' }],
    [{ start: 0, end: source.length - 1, scope: null }],
    [{ start: 0, end: 2, scope: "comment" }],
    [{ start: 0, end: 0, scope: null }, ...result.tokens],
  ]) {
    for (const render of [renderAnsi, renderHtml])
      assert.throws(() => render({ ...result, tokens }))
  }
})

test("size, Unicode and cooperative time limits leave the next parse intact", async () => {
  const h = await createHighlighter()
  try {
    const good = "fn next() { 42 }"
    const before = h.highlight(good)
    assert.equal(h.highlight("fn broken(").hasErrors, true)
    for (const invalid of [null, 1, "\udc00", "a\ud800z"]) {
      assert.throws(() => h.highlight(invalid), TypeError)
    }
    for (const timeoutMs of [0, -1, NaN, Infinity]) {
      assert.throws(() => h.highlight("", { timeoutMs }), RangeError)
    }
    const long = "//" + "x".repeat(MAX_SOURCE_LENGTH - 2)
    assertPartition(h.highlight(long), long)
    assert.throws(
      () => h.highlight(long + "x"),
      (e) => e instanceof HighlightLimitError && e.reason === "size",
    )
    assert.throws(
      () => h.highlight("fn f() {".repeat(2000), { timeoutMs: Number.MIN_VALUE }),
      (e) => e instanceof HighlightLimitError && e.reason === "timeout",
    )
    assert.deepEqual(h.highlight(good), before)
    assert.equal(h.highlight("fn f(){ " + 'r##"a\n'.repeat(1280)).hasErrors, true)
    assert.deepEqual(h.highlight(good), before)
  } finally {
    h.dispose()
  }
})

test("random malformed documents preserve source and escape controls", async () => {
  const h = await createHighlighter()
  const atoms = [
    "\r",
    "\n",
    "\r\n",
    "\0",
    "\x1b",
    "\x9b",
    "\u202e",
    "\ufeff",
    "e\u0301",
    "🩸",
    "K",
    "ſ",
    "<img>",
    "&",
    "fn ",
    "r#",
    '"',
    "\\",
    "//",
    "///",
    "\x24{",
    "$",
    "try",
    "{}",
    "=>",
    "1",
    ">>",
    "@#1a",
    "if",
    "\t",
    ".",
  ]
  let seed = 0x9e3779b9
  const pick = (n) => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 8) % n
  try {
    for (let i = 0; i < 512; i++) {
      const text = Array.from({ length: pick(40) }, () => atoms[pick(atoms.length)]).join("")
      const source = i % 2 ? text : "fn f() { " + text + " }"
      const result = h.highlight(source)
      assertPartition(result, source)
      assert.deepEqual(result, h.highlight(source))
      assert.equal(renderAnsi(result, { color: false }), safeText(source))
      assert.doesNotMatch(
        renderHtml(result).replace(/<\/?span(?: class="blood-[a-z-]+")?>/g, ""),
        /[<>\r\0]/,
      )
    }
    for (const offset of [5116, 5117, 5118, 5119, 5120, 10239]) {
      const text = "//" + " ".repeat(offset - 2) + "🩸\nfn next() {}"
      const result = h.highlight(text)
      assertPartition(result, text)
      assert.equal(result.tokens.find((t) => t.scope === "function").start, offset + 6)
    }
  } finally {
    h.dispose()
  }
})

test("NUL in a comment cannot promote commented code to a declaration", async () => {
  const source = "// abc\0 fn within() {}\npub fn literal() -> u32 { '\0' }\n"
  const result = await highlight(source)
  assertPartition(result, source)
  assert.equal(result.hasErrors, false)
  const text = (scope) =>
    result.tokens.filter((t) => t.scope === scope).map((t) => source.slice(t.start, t.end))
  assert.deepEqual(text("comment"), ["// abc\0 fn within() {}"])
  assert.deepEqual(text("function"), ["literal"])
  assert.deepEqual(text("character"), ["'\0'"])
  assert.equal(renderAnsi(result, { color: false }), source.replaceAll("\0", "\\0"))
})

test("NUL never doubles as end of input at a line or inside a literal", async () => {
  const h = await createHighlighter()
  try {
    for (const eol of ["\r\n", "\r", "\n"]) {
      for (const left of ["", "x", "🌿", " ".repeat(5117)]) {
        for (const right of ["", "K", "🩸", "\0"]) {
          for (const marker of ["//", "///", "#!"]) {
            const comment = marker + left + "\0" + right + " fn hidden() {}"
            const source = comment + eol + "pub fn literal() -> u32 { '\0' }" + eol
            const result = h.highlight(source)
            assert.equal(result.hasErrors, false)
            assertPartition(result, source)
            assert.equal(result.tokens[0].end, comment.length)
            assert.equal(result.tokens.filter((t) => t.scope === "function").length, 1)
            const char = result.tokens.find((t) => t.scope === "character")
            assert.equal(source.slice(char.start, char.end), "'\0'")
          }
        }
      }
    }
    for (const expr of ['"a\0b"', 'b"\0"', 'r#"\0"#', '"""\n  x\0\n  """']) {
      const source = "fn sample() { " + expr + " }"
      const result = h.highlight(source)
      assert.equal(result.hasErrors, false)
      assertPartition(result, source)
    }
    for (const source of ["\0", "fn f() { \0 }", "abc\0fn f() {}", "\0".repeat(4000)]) {
      assert.equal(h.highlight(source).hasErrors, true)
    }
  } finally {
    h.dispose()
  }
})
