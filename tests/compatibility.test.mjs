import assert from "node:assert/strict"
import { test } from "node:test"
import { createHighlighter } from "../dist/js/index.js"
import { numericWords } from "../spec/numeric.mjs"
import { category, loadGrammar, tokenize } from "./cursor/textmate.mjs"

// Exercise ordinary source, manifests, contextual names, raw identifiers,
// role-sensitive punctuation and all of the string boundary mechanisms.
const probes = [
  "/// 🩸 Documentation\nnamespace demo",
  "@derive(Eq)\nstruct Counter { value: i64 }",
  "fn increment(n: i64) -> i64 { n + 0x2a }",
  'fn example() { let name = "Ada"\n "Hello, ${name}! $$ \\n" }',
  "fn numbers() { [1__2__f64, 1.5__f32, 1e+3__f64] }",
  "fn contract(x: u64) -> u64 ensures |y| y == x { x }",
  "fn flags() { true && !false || false }",
  'fn literals() { let x = r##"// fn"##\n let b=b"Hi"\n let c=c"Hi"\n \'a\' }',
  "fn named() { let r#fn = 1\n obj.if()\n obj.r#while()\n obj.0.1 }",
  "fn calling() { Option.Some(42) }",
  'fn f() { let x = http.html"""\n    <p> " $name\n    """\n}\nfn next() {}',
  "fn f() { quote { $x } }",
  'Package { name: "demo", version: "0.1.0" }',
  'Workspace { members: ["foo"] }',
  "\ufeff#! /usr/bin/env blood\r// next K\rpub fn main() {}",
  "fn f() { let x = foo@#1abc }",
  "fn mix<T>(x: T) -> T { x }",
  "fn f(x: i64) -> i64 { if x > 0 { x } else { -x } }",
  'fn f() { "head ${fmt"str ${1+2}"} tail" }',
]

// Require each known contextual disagreement to be witnessed, without a broad
// waiver for other names, scopes or punctuation in the same family.
const exceptions = [
  ["$", "punctuation.special", "string"],
  ["'a'", "character", "string"],
  ["0", "property", "number"],
  ["1", "property", "number"],
  ["<", "punctuation.bracket", "operator"],
  [">", "punctuation.bracket", "operator"],
  ["Eq", "variable", "type"],
  ["Option", "variable", "type"],
  ["Some", "function.call", "constructor"],
  ["demo", "module", "variable"],
  ["fmt", "tag", "function"],
  ["html", "tag", "function"],
  ["n", "variable.parameter", "property"],
  ["x", "variable.parameter", "property"],
]

test("Wasm and Cursor agree at non-whitespace source positions except recorded roles", async () => {
  const h = await createHighlighter()
  const grammar = await loadGrammar()
  const expected = new Set(exceptions.map((x) => JSON.stringify(x)))
  const observed = new Set()
  let positions = 0
  try {
    for (const probe of probes) {
      for (const eol of ["\n", "\r", "\r\n"]) {
        const source = probe.replace(/[\r\n]/g, eol)
        const result = h.highlight(source)
        assert.equal(result.hasErrors, false, source)
        const spans = tokenize(grammar, source)
        for (const { start, end, scope } of result.tokens) {
          for (let i = start; i < end; ++i) {
            if (/\s/u.test(source[i])) continue
            const tm = spans.find((s) => s.start <= i && i < s.end)
            assert.ok(tm && scope, `Unclassified position ${i} in ${source}`)
            const kind = category(tm.scopes)
            assert.ok(kind, `Unknown TextMate category at ${i} in ${source}`)
            if (kind !== scope.split(".")[0]) {
              const witness = JSON.stringify([source.slice(start, end), scope, kind])
              assert.ok(expected.has(witness), `${witness} at ${i} in ${source}`)
              observed.add(witness)
            }
            positions++
          }
        }
      }
    }
  } finally {
    h.dispose()
  }
  assert.deepEqual(observed, expected)
  assert.ok(positions > 1500)
})

test("contextual declaration words stay names before in and is", async () => {
  const h = await createHighlighter()
  const grammar = await loadGrammar()
  try {
    for (const word of ["layer", "service", "type", "trait", "bundle"]) {
      for (const [head, op, tail] of [
        ["for", "in", "0..3u32 {}"],
        ["assert", "is", ".Some"],
        ["if", "is", ".Some {}"],
        ["if (", "is", ".Some) {}"],
        ["let x =", "is", ".Some"],
        ["call(", "is", ".Some)"],
      ]) {
        const text = `fn f() { ${head}  ${word}\t${op} ${tail} }`
        const result = h.highlight(text)
        assert.equal(result.hasErrors, false, text)
        const spans = tokenize(grammar, text)
        const start = text.indexOf(word)
        for (const [position, expected] of [
          [start, "variable"],
          [start + word.length + 1, "keyword"],
        ]) {
          const actual = spans.find((t) => t.start === position)
          assert.equal(category(actual.scopes), expected, text)
          assert.equal(result.tokens.find((t) => t.start === position).scope, expected, text)
        }
      }
      // A real declaration must retain its name, including contextual spellings.
      const suffixes = {
        layer: ": Thing {}",
        service: "{}",
        type: "= i64 where self != 0",
        trait: "{}",
        bundle: "= { Thing }",
      }
      for (const name of ["is", "in"]) {
        const declared = `${word} ${name} ${suffixes[word]}`
        const position = word.length + 1
        const token = tokenize(grammar, declared).find((t) => t.start === position)
        assert.equal(category(token.scopes), "type", declared)
        const result = h.highlight(declared)
        assert.equal(result.hasErrors, false, declared)
        assert.equal(result.tokens.find((t) => t.start === position).scope, "type", declared)
      }
    }
  } finally {
    h.dispose()
  }
})

// Blood 0.0.30 improves diagnostic wording for these rejected lexemes; their
// accepted lexical language is unchanged from 0.0.28. The compiler consumes
// the whole contiguous word before validating the digits and suffix.
test("radix, exponent and raw identifier failures cannot look like valid numbers", async () => {
  const h = await createHighlighter()
  const grammar = await loadGrammar()
  const invalid = [
    "0b",
    "0B",
    "0o",
    "0O",
    "0x",
    "0X",
    "0b2",
    "0o8",
    "0xg",
    "0b102",
    "0B102",
    "0b10f32",
    "0b10f64",
    "0b10foo",
    "0o178",
    "0O179",
    "0o7f32",
    "0o7f64",
    "0o17foo",
    "0x1g",
    "0X1g",
    "0x1foo",
    "1foo",
    "1f16",
    "0b1_",
    "0b1_u8",
    "0o7_",
    "0o7_u8",
    "0x1_",
    "0x1_u8",
    "0b1_2",
    "0o7_8",
    "0x1_g",
    "0x_1",
    "1_i64",
    "1_e3",
    "1e_3",
    "1e+_3",
    "1e-_3",
    "1e-",
    "1.2u64",
    "1.2e+",
    "1_.2",
    "r#0",
    "r#0abc",
    "r#123",
    "r##1",
    "r#r#1",
    "bar#1",
  ]
  try {
    for (const word of invalid) {
      const source = `fn f() { ${word} }\nfn next() { 42 }`
      const start = source.indexOf(word),
        end = start + word.length
      const result = h.highlight(source)
      assert.ok(result.hasErrors, word)
      assert.ok(
        !result.tokens.some((t) => t.start < end && t.end > start && t.scope === "number"),
        word,
      )
      const lexical = tokenize(grammar, source)
      assert.ok(
        !lexical.some((t) => t.start < end && t.end > start && category(t.scopes) === "number"),
        word,
      )
      assert.equal(
        result.tokens.find((t) => t.start === source.lastIndexOf("42")).scope,
        "number",
        word,
      )
      assert.equal(
        category(lexical.find((t) => t.start === source.lastIndexOf("42")).scopes),
        "number",
        word,
      )
    }
    for (const word of [
      "0b10u8",
      "0B10i32",
      "0b10u64",
      "0o77u8",
      "0O77i32",
      "0o77u64",
      "0xffu8",
      "0Xffi32",
      "0xffu64",
      "0xf32",
      "0xf64",
      "1f32",
      "1f64",
      "1_2.3__f32",
      "1e3_f64",
      "1e-3",
      "1e+3",
      "1__2u64",
    ]) {
      const source = `fn f() { ${word} }`
      const start = source.indexOf(word),
        end = start + word.length
      const result = h.highlight(source)
      assert.equal(result.hasErrors, false, word)
      assert.deepEqual(
        result.tokens.find((t) => t.start === start),
        { start, end, scope: "number" },
        word,
      )
      const actual = tokenize(grammar, source).find((t) => t.start === start)
      assert.equal(actual.end, end, word)
      assert.equal(category(actual.scopes), "number", word)
    }
  } finally {
    h.dispose()
  }
})

test("finite numeric shape model agrees with both real engines on 10,910 words", async () => {
  const h = await createHighlighter()
  const grammar = await loadGrammar()
  let checked = 0
  try {
    for (const { word, valid } of numericWords()) {
      const source = `fn f() { ${word} }`
      const start = source.indexOf(word),
        end = start + word.length
      const result = h.highlight(source)
      const treeNumbers = result.tokens.filter(
        (t) => t.start < end && t.end > start && t.scope === "number",
      )
      const tmNumbers = tokenize(grammar, source).filter(
        (t) => t.start < end && t.end > start && category(t.scopes) === "number",
      )
      assert.equal(result.hasErrors, !valid, word)
      for (const numbers of [treeNumbers, tmNumbers]) {
        assert.equal(numbers.length, valid ? 1 : 0, word)
        if (valid) assert.deepEqual([numbers[0].start, numbers[0].end], [start, end], word)
      }
      checked++
    }
  } finally {
    h.dispose()
  }
  assert.equal(checked, 10_910)
})

test("invalid numeric and raw words stay local, with strings and comments shielded", async () => {
  const h = await createHighlighter()
  const grammar = await loadGrammar()
  try {
    for (const [source, word] of [
      ["fn r#123() {}", "r#123"],
      ["fn f() { let r#123 = 1 }", "r#123"],
      ["fn f() { x.r#123 }", "r#123"],
      ["@r#123\nfn f() {}", "r#123"],
      ["struct r#123 {}", "r#123"],
      ['fn f() { "${r#0}" }', "r#0"],
      ["fn f() { -0b102 }", "0b102"],
      ['fn f() { "${0x1foo}" }', "0x1foo"],
      ["fn f() { let x = 0b" + "1_".repeat(32_768) + "2 }", "0b" + "1_".repeat(32_768) + "2"],
    ]) {
      const text = source + "\nfn next() { 42 }"
      const start = text.indexOf(word),
        end = start + word.length
      const result = h.highlight(text, { timeoutMs: 4000 })
      assert.ok(result.hasErrors, source.slice(0, 80))
      assert.ok(!result.tokens.some((t) => t.start < end && t.end > start && t.scope === "number"))
      assert.ok(
        !tokenize(grammar, text).some(
          (t) => t.start < end && t.end > start && category(t.scopes) === "number",
        ),
      )
      assert.equal(result.tokens.find((t) => t.start === text.lastIndexOf("42")).scope, "number")
    }
    for (const [source, expected] of [
      ['fn f() { "0x1foo r#123" }', "string"],
      ['fn f() { r##"0x1foo r#123"## }', "string"],
      ['fn f() { b"0x1foo r#123" }', "string"],
      ['fn f() { c"0x1foo r#123" }', "string"],
      ['test "0x1foo r#123" {}', "string"],
      ["fn f() { // 0x1foo r#123\n42 }", "comment"],
    ]) {
      const start = source.indexOf("0x1foo"),
        end = start + "0x1foo r#123".length
      const result = h.highlight(source)
      assert.equal(result.hasErrors, false, source)
      for (const token of result.tokens.filter((t) => t.start < end && t.end > start))
        assert.equal(token.scope, expected, source)
      for (const token of tokenize(grammar, source).filter((t) => t.start < end && t.end > start))
        assert.equal(category(token.scopes), expected, source)
    }
  } finally {
    h.dispose()
  }
})

test("raw dotted function names keep the whole prefix as a variable", async () => {
  const h = await createHighlighter()
  const grammar = await loadGrammar()
  try {
    // Upstream Blood 0.0.30 editors/tree-sitter/test/highlight/functions.blood.
    // The lexical declaration pattern must not backtrack to bare `r` and
    // style the escaped keyword as a separate storage token.
    for (const word of ["r#type", "r#fn", "r#r"]) {
      for (const dotted of [true, false]) {
        const source = `fn ${word}${dotted ? ".sum" : ""}(p: i32) -> i32 { p }`
        const start = source.indexOf(word),
          end = start + word.length
        const role = dotted ? "variable" : "function"
        const result = h.highlight(source)
        assert.equal(result.hasErrors, false)
        assert.deepEqual(
          result.tokens.find((t) => t.start === start),
          { start, end, scope: role },
        )
        const lexical = tokenize(grammar, source)
        const token = lexical.find((t) => t.start === start)
        assert.equal(token.end, end)
        assert.equal(category(token.scopes), role)
        if (dotted) {
          const method = source.indexOf("sum")
          assert.equal(result.tokens.find((t) => t.start === method).scope, "function")
          assert.equal(category(lexical.find((t) => t.start === method).scopes), "function")
        }
      }
    }
  } finally {
    h.dispose()
  }
})
