import assert from "node:assert/strict"
import { test } from "node:test"
import { createHighlighter } from "../dist/js/index.js"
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
