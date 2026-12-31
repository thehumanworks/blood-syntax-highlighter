import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { verifyModel, witnesses } from "../../spec/cursor.mjs"
import { category, loadGrammar, tokenize } from "./textmate.mjs"

const grammar = await loadGrammar()

function words(source) {
  return tokenize(grammar, source)
    .map(({ start, end, scopes }) => [source.slice(start, end), category(scopes)])
    .filter(([text]) => text.trim())
}

function scopesAt(source, marker) {
  const index = source.indexOf(marker)
  assert.notEqual(index, -1, marker)
  const token = tokenize(grammar, source).find(({ start, end }) => start <= index && index < end)
  assert.ok(token, marker)
  return token.scopes
}

test("manifest identifies the editor grammar, both file extensions and no executable entry", () => {
  const pkg = JSON.parse(
    readFileSync(new URL("../../editors/cursor/package.json", import.meta.url)),
  )
  const { languages, grammars } = pkg.contributes
  assert.equal(languages.length, 1)
  assert.equal(languages[0].id, "blood")
  assert.deepEqual(languages[0].extensions, [".blood", ".🩸"])
  assert.deepEqual(grammars, [
    { language: "blood", scopeName: "source.blood", path: "./blood.tmLanguage.json" },
  ])
  for (const field of ["activationEvents", "browser", "main", "dependencies"])
    assert.ok(!(field in pkg))
  assert.deepEqual(scopesAt("fn greet() {}", "fn"), ["source.blood", "storage.type.blood"])
})

test("bounded state model and on-engine replay of keyword and comment shielding", () => {
  verifyModel()
  let checked = 0
  let taggedCount = 0
  for (const { rows, stack, tagged } of witnesses()) {
    if (tagged) taggedCount++
    let state = null
    for (const [line, expected] of rows) {
      const row = grammar.tokenizeLine(line, state, 1000)
      assert.ok(!row.stoppedEarly)
      state = row.ruleStack
      if (expected) {
        const [token] = row.tokens
        assert.equal(category(token.scopes), expected, `${stack.join(" / ")} on ${line}`)
        assert.equal(token.startIndex, 0)
        assert.ok(token.endIndex >= line.length)
        checked++
      }
    }
    assert.equal(state.depth, 1)
  }
  assert.equal(taggedCount, 139)
  assert.equal(checked, 35_696)
})

test("CR, LF, CRLF, BOM, script and documentation lines preserve UTF-16 offsets", () => {
  for (const eol of ["\n", "\r", "\r\n"]) {
    const lines = [
      "\ufeff#!/usr/bin/env blood",
      "/// 🩸 ſ K",
      "//// ✨",
      "// a\u2028fn\u2029",
      "",
      "fn demo() {}",
    ]
    const source = lines.join(eol)
    const spans = tokenize(grammar, source)
    assert.equal(spans.map((t) => source.slice(t.start, t.end)).join(""), lines.join(""))
    for (const span of spans) assert.ok(!/[\uDC00-\uDFFF]/.test(source[span.start]))
    assert.equal(spans[0].scopes.at(-1), "comment.line.number-sign.blood")
    assert.equal(spans[1].scopes.at(-1), "comment.line.documentation.blood")
    assert.equal(spans[2].scopes.at(-1), "comment.line.documentation.blood")
    assert.equal(spans[3].scopes.at(-1), "comment.line.double-slash.blood")
    assert.equal(spans[4].start, source.lastIndexOf("fn"))
    assert.equal(category(spans[4].scopes), "keyword")
  }
  assert.equal(
    words("\n#!fn").some(([, kind]) => kind === "comment"),
    false,
  )
  assert.equal(
    words("/* no */").some(([, kind]) => kind === "comment"),
    false,
  )
  assert.deepEqual(tokenize(grammar, "\r\n\n"), [])
})

test("dot members, generic functions, escaped names, tuple indices and pins", () => {
  assert.deepEqual(words("a.0.1.fn<T>(r#let)@#1af"), [
    ["a", "variable"],
    [".", "punctuation"],
    ["0", "number"],
    [".", "punctuation"],
    ["1", "number"],
    [".", "punctuation"],
    ["fn", "function"],
    ["<", "operator"],
    ["T", "type"],
    [">", "operator"],
    ["(", "punctuation"],
    ["r#let", "variable"],
    [")", "punctuation"],
    ["@#1af", "attribute"],
  ])
  for (const name of ["if", "test", "true", "type", "where", "view", "region", "r#move", "r#mut"]) {
    assert.equal(words(`x . ${name}`).at(-1)[1], "property")
  }
  for (const name of ["prop", "linear", "scope", "view", "copy", "as", "r#fn"]) {
    assert.equal(words(`let ${name} = 1`)[1][1], "variable")
    assert.equal(words(`fn ${name}<T>(x: T) {}`)[1][1], "function")
  }
  assert.equal(category(scopesAt("fn pkg.Pair.fold<T>() {}", "fold")), "function")
  assert.equal(category(scopesAt("f::<T>()", "f")), "function")
  assert.equal(category(scopesAt("@r#fn.foo(bar(42))", "r#fn")), "attribute")
  assert.equal(category(scopesAt("foo@#dead", "@#")), "attribute")
  for (const name of ["recur", "region", "copy", "as", "String", "Substring"]) {
    assert.notEqual(words(name)[0][1], "keyword")
  }
})

test("all supported number forms, range boundaries and shifts", () => {
  const numbers = [
    "1",
    "1__2",
    "0xA_Bu64",
    "0X2F",
    "0o7i32",
    "0B10u8",
    "1.25",
    "1e-3",
    "1E+6_f32",
    "1__2__f64",
    "42f32",
    "0.2e3f64",
  ]
  assert.deepEqual(
    words(numbers.join(" ")),
    numbers.map((n) => [n, "number"]),
  )
  for (const excluded of ["1f16", "0x_1", "0x1_", "1_", "0b2", "1_i64"]) {
    assert.equal(
      words(excluded).some(([, k]) => k === "number"),
      false,
      excluded,
    )
  }
  assert.deepEqual(words("0..=9 >>= 2"), [
    ["0", "number"],
    ["..=", "operator"],
    ["9", "number"],
    [">>=", "operator"],
    ["2", "number"],
  ])
})

test("manifest constructors and contextual concurrency words", () => {
  for (const name of ["Package", "Workspace", "Migration"]) {
    for (const dot of ["", "."]) {
      const source = `${dot}${name} { name: "demo" }`
      assert.equal(category(scopesAt(source, name)), "constructor")
      assert.equal(category(scopesAt(source, "name")), "property")
    }
  }
  for (const name of ["scope", "fork", "all", "race", "race_ok"]) {
    assert.equal(words(`${name} { }`)[0][1], "keyword")
    assert.equal(words(`if ${name} { }`)[1][1], "variable")
    assert.equal(words(`if (${name} { }) { }`)[2][1], "keyword")
  }
  assert.equal(words("scope(max_concurrency = 2) {}")[0][1], "keyword")
  assert.equal(words("with_timeout(10) {}")[0][1], "keyword")
})

test("tagged triple strings retain stray quotes and release the next function", () => {
  const source = 'let page = http.html"""\r\n  <p> " $name\r\n  """\r\nfn next() {}'
  assert.equal(category(scopesAt(source, "html")), "function")
  assert.equal(scopesAt(source, "<p>").at(-1), "string.quoted.triple.blood")
  assert.equal(scopesAt(source, "$name").at(-1), "variable.interpolation.blood")
  assert.equal(category(scopesAt(source, "fn")), "keyword")
  assert.equal(category(scopesAt(source, "next")), "function")
})

test("quoted test names, normal tags, nested code and splices", () => {
  for (const item of ["test", "prop"]) {
    for (const name of ['"$name ${f("in")}"', '"""\n  $name ${f("in")}\n  """']) {
      const source = `${item} ${name} { true }`
      assert.equal(category(scopesAt(source, "f(")), "string")
      assert.equal(category(scopesAt(source, "true")), "boolean")
      assert.ok(!scopesAt(source, "$name").includes("variable.interpolation.blood"))
    }
  }
  const nested = 'sql.where"😀${if ok { f({x: 1}, r#"${raw}"#) } else { "x" }} done"'
  assert.equal(category(scopesAt(nested, "where")), "function")
  assert.equal(category(scopesAt(nested, "if")), "keyword")
  assert.equal(category(scopesAt(nested, "f(")), "function")
  assert.equal(scopesAt(nested, "raw").at(-1), "string.quoted.double.raw.blood")
  assert.equal(category(scopesAt(nested, "done")), "string")
  assert.equal(category(scopesAt('r#r"${foo}"', "foo")), "variable")
  assert.equal(category(scopesAt('return"ok"', "return")), "keyword")
  const quote = "quote { $(mk(x)) + $y }"
  assert.equal(category(scopesAt(quote, "$(")), "punctuation")
  assert.equal(category(scopesAt(quote, "mk")), "function")
  assert.equal(scopesAt(quote, "$y").at(-1), "variable.interpolation.blood")
})

test("raw hash candidates, backslash escapes, C strings, bytes and character literals", () => {
  for (let count = 0; count <= 12; count++) {
    for (let candidate = 0; candidate <= 13; candidate++) {
      const source = "r" + "#".repeat(count) + '"\n"' + "#".repeat(candidate) + " fn"
      assert.equal(category(scopesAt(source, "fn")), candidate < count ? "string" : "keyword")
    }
  }
  const escapes = (source) =>
    tokenize(grammar, source)
      .filter(({ scopes }) => scopes.at(-1) === "constant.character.escape.blood")
      .map(({ start, end }) => source.slice(start, end))
  assert.deepEqual(escapes(String.raw`b"\xFF\u{41}$$"`), ["\\xFF"])
  assert.deepEqual(escapes(String.raw`c"\u{41}\x7F\x80\0\x00$$"`), ["\\u{41}", "\\x7F", "$$"])
  assert.deepEqual(escapes(String.raw`"\x7f\xFF\n\u{+42}$$"`), ["\\x7f", "\\n", "\\u{+42}", "$$"])
  assert.equal(scopesAt('b"$name"', "$name").at(-1), "string.quoted.double.bytes.blood")
  assert.equal(scopesAt("'🩸'", "🩸").at(-1), "constant.character.blood")
})

test("editing from a saved line checkpoint agrees with tokenizing again from the start", () => {
  function replay(lines, state = null) {
    const result = []
    for (const line of lines) {
      const row = grammar.tokenizeLine(line, state, 1000)
      assert.ok(!row.stoppedEarly)
      result.push(row.tokens)
      state = row.ruleStack
    }
    return { result, state }
  }

  const original = [
    "/// 🩸",
    "fn run() {",
    '  let s = fmt"""',
    '    "${if is_ready {',
    '      r##"literal }',
    '      "##',
    '    } else { "fallback" }}',
    '    """',
    "  print(s)",
    "}",
    "fn after() {}",
  ]
  for (const [i, text] of original.entries()) {
    const prefix = original.slice(0, i)
    const saved = replay(prefix)
    for (const edit of ["", '"', "}", '"#', "${", "\0\u2028", "// next", text]) {
      const suffix = [edit, ...original.slice(i + 1)]
      const changed = replay(suffix, saved.state)
      const fresh = replay([...prefix, ...suffix])
      assert.deepEqual(changed.result, fresh.result.slice(i))
      assert.ok(changed.state.equals(fresh.state))
    }
  }
})

test("seeded partial and malformed input preserves all non-EOL code units", () => {
  const fragments = [
    "",
    "/",
    "///",
    "/*",
    "\\",
    '"',
    'r##"',
    "'🩸'",
    "𐐷",
    "e\u0301",
    "K",
    "ſ",
    "\u202e",
    "\0",
    "#!",
    "\ufeff",
    '"""',
    "b",
    "c",
    "@",
    "@#9a",
    "if",
    "(",
    ")",
    "{",
    "}",
    "[",
    "]",
    "$",
    "$$",
    "${",
    "$(",
    "0x_",
    "..",
    "::",
    "\r",
    "\n",
    "\r\n",
    " ",
    "\t",
    "fn",
    "let view = ",
    "test ",
    "prop ",
  ]
  let seed = 0xface
  const pick = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return fragments[seed % fragments.length]
  }
  for (let n = 0; n < 256; n++) {
    const source = Array.from({ length: 32 }, pick).join("")
    const spans = tokenize(grammar, source)
    assert.equal(
      spans.map(({ start, end }) => source.slice(start, end)).join(""),
      source.replace(/[\r\n]/g, ""),
    )
    for (const { start, end } of spans) {
      assert.ok(!/[\uDC00-\uDFFF]/.test(source[start]))
      assert.ok(!/[\uD800-\uDBFF]/.test(source[end - 1]))
    }
  }
})

test("real Oniguruma finishes long near misses and deep interpolation within the guard", () => {
  const balanced = '"${'.repeat(128) + "42" + '}"'.repeat(128)
  const verbose = grammar.tokenizeLine(balanced, null, 2000)
  assert.ok(!verbose.stoppedEarly)
  assert.equal(verbose.ruleStack.depth, 1)
  // Use the binary API used by the editor for pathological nesting. Materializing
  // every ancestor scope for every token is quadratic in nesting depth.
  for (const line of [
    balanced,
    '"${'.repeat(4096),
    "9_".repeat(8192) + "f16",
    "n".repeat(16384) + "<",
    "fn a<".repeat(2048),
    "x." + "name.".repeat(3000),
    "r" + "#".repeat(2048) + '"' + ('"' + "#".repeat(2047)).repeat(7),
  ]) {
    const row = grammar.tokenizeLine2(line, null, 2000)
    assert.ok(!row.stoppedEarly, `Timed out after ${line.slice(0, 32)}...`)
    assert.equal(row.tokens[0], 0)
    assert.ok(row.tokens.length >= 2)
  }
})

test("editor metadata switches from literal to expression and back without leaking", () => {
  const encoded = (line) => {
    const row = grammar.tokenizeLine2(line, null, 1000)
    assert.ok(!row.stoppedEarly)
    return [...row.tokens]
  }
  // Compare references in a neutral theme instead of assuming private bit flags.
  const code = encoded("name")[1]
  const literal = encoded('"text"')[1]
  const comment = encoded("// text")[1]
  assert.equal(new Set([code, literal, comment]).size, 3)
  const source = '"text ${f("q")} more"'
  const offsets = ["${", '"q"', ")", " more"].map((text) => source.indexOf(text))
  assert.deepEqual(encoded(source), [
    0,
    literal,
    offsets[0],
    code,
    offsets[1],
    literal,
    offsets[2],
    code,
    offsets[3],
    literal,
  ])
})

test("fixed lexical inventory in representative code contexts", () => {
  // Derived from compiler/syntax/parse/token/kinds.blood. Cover contextual
  // words separately from retired spellings and identifiers like 'copy'.
  const keywords = `namespace priv fn struct enum const test requires ensures view mut move let
    if else match loop for continue while return break assert fail try provide scope fork all
    race quote race_ok with_timeout dyn is in where from needs fails catch extern service layer
    bundle default trait impl type linear defer errdefer shareable pub prop`.split(/\s+/)
  const context = { with_timeout: "(n) {}", view: " val", dyn: " Shape" }
  for (const word of keywords) {
    const [token] = words(word + (context[word] ?? " {}"))
    assert.deepEqual(token, [word, "keyword"])
    assert.deepEqual(words("r#" + word), [["r#" + word, "variable"]])
  }
  const types = "bool str i8 i16 i32 i64 u8 u16 u32 u64 f16 f32 f64 Self simd buf".split(" ")
  for (const name of types) assert.equal(words(name + "<")[0][1], "type", name)
  const operators = `? = < > + - * / % & | ^ ! ~ .. ... -> => == != <= >= << >>
    && || ?? ..= += -= *= /= %= &= |= ^= <<= >>=`.split(/\s+/)
  for (const op of operators) assert.deepEqual(words(op), [[op, "operator"]])
  for (const p of "(){}[],:;.") assert.deepEqual(words(p), [[p, "punctuation"]])
})

test("nested literals in test name holes neither interpolate nor hide the next declaration", () => {
  // The compiler decodes the entire braced segment as text but still scans
  // nested literals to find its matching brace, including escaped tags.
  const inner = [
    'b"${"',
    'c"$${"',
    'r#r"\\""',
    'r#b"${f("}")}"',
    'r#c"${f("}")}"',
    'r##" } "##',
    '"""\n " fn\n """',
    'sql"""\n "${b"${"}\n """',
  ]
  for (const literal of inner) {
    for (const expr of [literal, "{ " + literal + " }"]) {
      const source = 'test "${' + expr + '}" {}\nfn next() {}'
      const tokens = tokenize(grammar, source)
      const boundary = source.indexOf(" {}")
      for (const { start, scopes } of tokens) {
        if (start >= 6 && start < boundary) assert.equal(category(scopes), "string", source)
      }
      assert.equal(category(scopesAt(source, "next()")), "function", source)
    }
  }
})
