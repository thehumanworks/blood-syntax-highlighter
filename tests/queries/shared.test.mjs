import assert from "node:assert/strict"
import { after, test } from "node:test"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { CaptureQuantifier, Language, Parser, Query } from "web-tree-sitter"
import { expected } from "../../spec/model.mjs"

await Parser.init()
const language = await Language.load("tree-sitter-blood.wasm")
const parser = new Parser()
parser.setLanguage(language)
const read = (path) => readFileSync(path, "utf8")
const compile = (name) => new Query(language, read(`queries/${name}.scm`))
const query = compile("highlights")
const zed = new Query(language, read("editors/zed/languages/blood/highlights.scm"))
const outline = compile("outline")
const brackets = compile("brackets")
const indents = compile("indents")

after(() => {
  for (const q of [query, zed, outline, brackets, indents]) q.delete()
  parser.delete()
})

function onTree(source, check, hasError = false) {
  const tree = parser.parse(source)
  try {
    assert.equal(tree.rootNode.hasError, hasError, source)
    return check(tree.rootNode)
  } finally {
    tree.delete()
  }
}

// The order of Query.captures matters to editor hosts. Use its last capture
// at each range, then compare with the independent pointwise priority oracle.
function tokens(source, hasError = false, q = query) {
  return onTree(
    source,
    (root) => {
      const captures = q.captures(root)
      assert.equal(q.didExceedMatchLimit(), false, source)
      const winners = []
      const intervals = []
      for (const { node, name: scope, patternIndex: pattern } of captures) {
        const { startIndex: start, endIndex: end } = node
        if (start === end) continue
        assert.equal(source.slice(start, end), node.text)
        // Scalar type names and a few keyword wrappers contain one coextensive
        // anonymous token. No other nonempty children may be painted as a unit.
        if (node.childCount) {
          assert.equal(node.childCount, 1, node.toString())
          assert.equal(node.firstChild.text, node.text)
          assert.equal(node.firstChild.isNamed, false)
        }
        intervals.push({ start, end, scope, pattern })
        const last = winners.at(-1)
        if (last && last.start === start && last.end === end) winners.pop()
        else assert.ok(!last || last.end <= start, `Unexpected overlap in ${source}`)
        winners.push({ start, end, scope })
      }
      const oracle = expected(source.length, intervals)
      if (!hasError) {
        for (const { start, end, scope } of oracle) {
          if (!scope) assert.match(source.slice(start, end), /^[\s\u200b\u2060]+$/u, source)
        }
      }
      assert.deepEqual(
        winners,
        oracle.filter((token) => token.scope),
        source,
      )
      return winners.map(({ start, end, scope }) => [scope, source.slice(start, end)])
    },
    hasError,
  )
}

const { lines } = JSON.parse(read("tests/queries/roles.json"))
const fixture = lines.map((line) => line.map(([, text]) => text).join("")).join("\n") + "\n"
const golden = lines.flat().filter(([scope]) => scope)
const zedNames = new Map(
  Object.entries({
    "comment.documentation": "comment.doc",
    "variable.builtin": "variable.special",
    "function.call": "function",
    module: "variable",
    character: "string",
  }),
)

test("all 27 canonical roles and Zed equivalents have the expected ranges and winners", () => {
  assert.equal(query.captureNames.length, 27)
  assert.deepEqual(new Set(query.captureNames), new Set(golden.map(([scope]) => scope)))
  assert.deepEqual(tokens(fixture), golden)
  assert.deepEqual(
    tokens(fixture, false, zed),
    golden.map(([scope, text]) => [zedNames.get(scope) ?? scope, text]),
  )
  for (const q of [query, zed]) {
    for (const quantifiers of q.captureQuantifiers) {
      assert.deepEqual(quantifiers.filter(Boolean), [CaptureQuantifier.One])
    }
  }
})

test("every lexical terminal in the generated grammar has an assigned rule", () => {
  const nodes = JSON.parse(read("src/node-types.json"))
  const highlight = read("queries/highlights.scm")
  const segment = nodes.find((node) => node.type === "path_segment").fields.name
  assert.ok(segment.required && !segment.multiple)
  assert.deepEqual(segment.types.map(({ type }) => type).sort(), ["identifier", "raw_identifier"])
  assert.deepEqual(
    nodes
      .filter((node) => node.fields?.property)
      .map(({ type }) => type)
      .sort(),
    ["applied_member_expr", "member_expr"],
  )
  const wrappers = new Set([
    "pub",
    "priv",
    "quote",
    "true",
    "false",
    "bool",
    "str",
    "u8",
    "u16",
    "u32",
    "u64",
    "i8",
    "i16",
    "i32",
    "i64",
    "f16",
    "f32",
    "f64",
  ])
  for (const node of nodes) {
    if (!node.named && !wrappers.has(node.type)) {
      assert.ok(highlight.includes(JSON.stringify(node.type)), node.type)
    } else if (node.named && !node.children && !Object.keys(node.fields ?? {}).length) {
      // Unit consists of ordinary opening and closing parentheses. A malformed
      // numeric word stays unstyled rather than impersonating valid numbers.
      if (node.type !== "unit" && node.type !== "invalid_number")
        assert.ok(highlight.includes(`(${node.type})`), node.type)
    }
  }
})

function* combinations(values, depth) {
  if (!depth) return yield []
  for (const prefix of combinations(values, depth - 1)) {
    for (const value of values) yield [...prefix, value]
  }
}

test("dotted declarations and expressions handle comments, raw names and generics", () => {
  let count = 0
  for (let size = 1; size <= 3; size++) {
    for (const ids of combinations(["x", "r#if"], size)) {
      for (const comments of combinations(["", " // regular\n", " /// doc\n // regular\n"], size)) {
        for (const generic of ["", "<T>"]) {
          const names = ids.map((id, i) => id + i)
          const path = names.map((name, i) => name + comments[i]).join(".")
          const source = `fn ${path}${generic}() { ${path} }\n`
          const got = tokens(source).filter(([, text]) => names.includes(text))
          assert.deepEqual(
            got,
            [
              ...names.map((name, i) => [i === size - 1 ? "function" : "variable", name]),
              ...names.map((name, i) => [i ? "property" : "variable", name]),
            ],
            source,
          )
          count++
        }
      }
    }
  }
  assert.equal(count, 516)
})

function checkRoles(source, roles) {
  const pairs = tokens(source)
  for (const [text, role] of Object.entries(roles)) {
    const matches = pairs.filter(([, value]) => value === text).map(([scope]) => scope)
    assert.deepEqual(matches, Array.isArray(role) ? role : [role], `${text} in ${source}`)
  }
}

test("member, applied and closure calls specialize only their callees", () => {
  for (const head of ["call", "r#fn", "x.r#fn", "x.if", "x.a.call", "Container<T>.call"]) {
    const callee = head.split(".").at(-1)
    for (const suffix of ["()", "<U>()", " { a, b => a }", "<U> { a, b => a }"]) {
      checkRoles(`fn f() { ${head}${suffix} }`, { [callee]: "function.call" })
    }
  }
  checkRoles("fn f() { x.0.1; a.foo; m.make@#12af(); q.with { x, y => 0 } }", {
    0: ["property", "number"],
    1: "property",
    foo: "property",
    make: "function.call",
    "@#12af": "attribute",
    with: "function.call",
    x: ["variable", "variable.parameter"],
    y: "variable.parameter",
  })
})

test("data, declarations, fields and type syntax have contextual roles", () => {
  for (const head of ["Package", "Workspace", "Migration"]) {
    checkRoles(`${head} { name: "demo" }`, { [head]: "constructor", name: "property" })
  }
  checkRoles("@meta.add(key: 1) pub enum Opt<T> { Empty, Some { value: T } }", {
    meta: "attribute",
    add: "attribute",
    key: "property",
    Opt: "type",
    T: ["type", "type"],
    Empty: "constructor",
    Some: "constructor",
    value: "property",
  })
  checkRoles(
    "fn f(a: simd<u32, 4>, b: buf<i16>) { x < y; x > z; .Some(9); Box<T> { n: ?3:i32 } }",
    {
      simd: "type.builtin",
      buf: "type.builtin",
      Some: "constructor",
      Box: "constructor",
      "?": "punctuation.special",
      "<": ["punctuation.bracket", "punctuation.bracket", "operator", "punctuation.bracket"],
      ">": ["punctuation.bracket", "punctuation.bracket", "operator", "punctuation.bracket"],
    },
  )
  checkRoles("fn f(x: T) -> U from { x } needs { Clock } fails net.Error { x }", {
    x: ["variable.parameter", "variable", "variable"],
    Clock: "type",
    net: "type",
    Error: "type",
  })
})

test("services, layers, closures and contracts exercise every remaining pattern", () => {
  const forms = read("tests/queries/forms.blood")
  checkRoles(forms, {
    Measure: "type",
    Transform: "type",
    value: ["variable.parameter", "variable"],
    Clock: ["type", "type", "type", "type"],
    Watch: "type",
    tick: "variable",
    Needs: "type",
    "r#map": "function",
    arg: ["variable.parameter", "variable", "variable"],
    state: ["variable", "variable"],
    scope: "keyword",
    max_concurrency: "property",
    label: "property",
    field: "property",
    item: ["variable.parameter", "variable"],
  })

  const missing = new Set(Array.from({ length: query.patternCount() }, (_, i) => i))
  for (const source of [
    fixture,
    forms,
    read("test/highlight/roles.blood"),
    'Package { name: "demo" }',
  ]) {
    onTree(source, (root) => {
      for (const capture of query.captures(root)) missing.delete(capture.patternIndex)
    })
  }
  const highlights = read("queries/highlights.scm")
  assert.deepEqual(
    Array.from(missing, (index) =>
      highlights.slice(query.startIndexForPattern(index), query.endIndexForPattern(index)),
    ),
    [],
  )
})

test("nested interpolation, plain test names, dollars, escapes and character literals", () => {
  checkRoles('fn f() { tag.f"""outer ${x.q("inner ${y}")} $$ $name \\n""" }', {
    f: ["function", "tag"],
    "${": ["punctuation.special", "punctuation.special"],
    "}": ["punctuation.special", "punctuation.special", "punctuation.bracket"],
    q: "function.call",
    y: "variable",
    $$: "string.escape",
    $name: "string.special",
    "\\n": "string.escape",
  })
  checkRoles('fn f() { b"$$\\x00"; c"$$"; r#"raw ${z}"#; quote { $(nested()) + $hole:T } }', {
    $: ["string", "string", "punctuation.special", "punctuation.special"],
    $$: "string.escape",
    "\\x00": "string.escape",
    'r#"raw ${z}"#': "string",
    nested: "function.call",
    hole: "string.special.symbol",
    T: "type",
  })
  for (const delimiter of ['"', '"""']) {
    checkRoles(`test ${delimiter}$name \${f(2)}${delimiter} {}`, {
      $name: "string",
      "${f(2)}": "string",
    })
  }
})

test("Unicode and all three newline spellings preserve comments and subsequent code", () => {
  for (const newline of ["\n", "\r\n", "\r"]) {
    const source = [
      "#!/usr/bin/env blood",
      "/// 🩸 ſK",
      'fn f() { "π 🦊"; // 漢字',
      "x.r#fn()",
      "}",
    ].join(newline)
    checkRoles(source, {
      "#!/usr/bin/env blood": "comment",
      "/// 🩸 ſK": "comment.documentation",
      "π 🦊": "string",
      "// 漢字": "comment",
      "r#fn": "function.call",
    })
  }
})

test("line-leading punctuation and contextual words follow the parser's chosen role", () => {
  checkRoles("fn f() { x\n-1 } fn g() { x\n- 1 }", { "-": ["operator", "operator"] })
  checkRoles("fn f() { apply(\n a\n |op: (A) -> B| op\n)\nx\n|y + 1\n}", {
    "|": ["operator", "operator", "operator"],
    op: ["variable.parameter", "variable"],
  })
  checkRoles("fn f(try: T, fail: T) { let a = try?; let b = fail?; try?1:u64; fail?2:E }", {
    try: ["variable.parameter", "variable", "keyword"],
    fail: ["variable.parameter", "variable", "keyword"],
    "?": ["operator", "operator", "punctuation.special", "punctuation.special"],
  })
  checkRoles("fn f() { let s = S { a: x\n is .None\n is: 3 }\n is(s) }", {
    is: ["keyword", "property", "function.call"],
  })
})

test("recovery keeps valid ranges before incomplete input", () => {
  for (const suffix of ['r#"unfinished', '"missing ${', "x.(", "👁", "let x = "]) {
    const source = `fn ok() {}\nfn broken() { ${suffix}`
    const result = tokens(source, true)
    assert.ok(result.some(([scope, text]) => scope === "function" && text === "ok"))
    assert.deepEqual(result, tokens(source, true))
  }
})

test("Zed outline, bracket and indent queries preserve structure", () => {
  const source = 'namespace net.db\nfn A.r#b.c<T>() { "${read()}" }\ntest "ok" {}'
  onTree(source, (root) => {
    const names = outline.matches(root).map(({ captures }) =>
      captures
        .filter((c) => c.name === "name")
        .map((c) => c.node.text)
        .join(""),
    )
    assert.deepEqual(names, ["net.db", "A.r#b.c", '"ok"'])
    const pairs = brackets
      .matches(root)
      .map(({ captures }) => captures.map((c) => c.node.text).join(""))
    assert.ok(pairs.includes("<>"))
    assert.ok(pairs.includes("${}"))
    assert.ok(indents.captures(root).some((c) => c.name === "indent" && c.node.type === "block"))
  })
})

test("native CLI and Wasm return the same ordered captures at UTF-8 byte ranges", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-query-"))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = join(folder, "roles.blood")
  const source = fixture + '/// K ſ\r\nfn r#fn() { "🩸 ${x.if()}"; q.get<T>(); x.0.1 }\n'
  writeFileSync(file, source)
  const result = spawnSync("tree-sitter", ["query", "--captures", "queries/highlights.scm", file], {
    encoding: "utf8",
    env: {
      ...process.env,
      XDG_CACHE_HOME: folder,
      TREE_SITTER_LIBDIR: folder,
      TREE_SITTER_DIR: folder,
    },
    timeout: 120000,
  })
  if (result.error?.code === "ENOENT") return t.skip("Tree-sitter CLI unavailable")
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  const rows = [0]
  for (const line of source.split("\n")) rows.push(rows.at(-1) + Buffer.byteLength(line) + 1)
  const pattern =
    /pattern:\s*(\d+), capture: \d+ - ([\w.]+), start: \((\d+), (\d+)\), end: \((\d+), (\d+)\)/g
  const native = Array.from(
    result.stdout.matchAll(pattern),
    ([, index, scope, row, start, lastRow, end]) => [
      Number(index),
      scope,
      rows[row] + Number(start),
      rows[lastRow] + Number(end),
    ],
  )
  const byte = (offset) => Buffer.byteLength(source.slice(0, offset))
  const wasm = onTree(source, (root) =>
    query
      .captures(root)
      .map(({ patternIndex, name, node }) => [
        patternIndex,
        name,
        byte(node.startIndex),
        byte(node.endIndex),
      ]),
  )
  assert.ok(native.length > 0, result.stdout)
  assert.deepEqual(native, wasm)
})

test("comments and line boundaries preserve member and interpolation captures", () => {
  checkRoles("fn f() { std.sys.Clock.Fixed; a.// note\n b.c }", {
    std: "variable",
    sys: "property",
    Clock: "property",
    Fixed: "property",
    a: "variable",
    b: "property",
    c: "property",
  })
  checkRoles("fn f() { x // note\n .foo(); Mod<T>. // comment\n r#type(); x\n.a\n-1 }", {
    foo: "function.call",
    "r#type": "function.call",
    a: "property",
    "-": "operator",
  })
  checkRoles('fn f() { "hi ${ // before\n x.y // after\n}" }', {
    "${": "punctuation.special",
    "}": ["punctuation.special", "punctuation.bracket"],
    y: "property",
  })
  const partial = tokens('fn f() { "hello ${x.}" }', true)
  assert.deepEqual(
    partial.filter(([scope]) => scope === "punctuation.special"),
    [
      ["punctuation.special", "${"],
      ["punctuation.special", "}"],
    ],
  )
})

test("both cursor APIs retain every member and delimiter at depth 2048", () => {
  const depth = 2048
  const prefix = "fn f() { "
  const indexes = Array.from({ length: depth }, (_, i) => i)
  const cases = [
    ["a.".repeat(depth) + "b", "property", indexes.map((i) => [2 * i + 2, 1])],
    ["a.".repeat(depth) + "f()", "property", indexes.map((i) => [2 * i + 2, 1])],
    [
      '"${'.repeat(depth) + "0" + '}"'.repeat(depth),
      "punctuation.special",
      [...indexes.map((i) => [3 * i + 1, 2]), ...indexes.map((i) => [3 * depth + 1 + 2 * i, 1])],
    ],
  ]
  for (const [body, scope, expectedRanges] of cases) {
    onTree(prefix + body + " }", (root) => {
      for (const method of ["matches", "captures"]) {
        const result = query[method](root, { matchLimit: 4096 })
        assert.equal(query.didExceedMatchLimit(), false)
        const captures = method === "matches" ? result.flatMap((match) => match.captures) : result
        const ranges = captures
          .filter((c) => c.name === scope)
          .map(({ node }) => [node.startIndex - prefix.length, node.endIndex - node.startIndex])
          .sort(([a], [b]) => a - b)
        assert.deepEqual(ranges, expectedRanges)
      }
    })
  }
})
