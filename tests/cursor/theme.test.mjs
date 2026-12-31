import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { cursorTheme } from "../../scripts/cursor-theme.mjs"
import { colors } from "../../scripts/palette.mjs"
import { loadThemedGrammar } from "./textmate.mjs"

const directory = new URL("../../editors/cursor/", import.meta.url)
const read = (file) => JSON.parse(readFileSync(new URL(file, directory), "utf8"))
const manifest = read("package.json")
const [entry] = manifest.contributes.themes
const theme = read(entry.path)

test("Blood Dark is an opt-in native theme with language-specific syntax rules", () => {
  assert.equal(entry.label, "Blood Dark")
  assert.equal(entry.uiTheme, "vs-dark")
  assert.equal(theme.name, entry.label)
  assert.ok(manifest.files.includes(entry.path.slice(2)))
  assert.equal(manifest.contributes.configurationDefaults, undefined)
  assert.deepEqual(theme, cursorTheme(colors))
  assert.deepEqual(theme.colors, {
    "editor.background": "#0a0a0a",
    "editor.foreground": "#e3e1dd",
    "editorBracketHighlight.foreground1": "#686868",
    "editorBracketHighlight.foreground2": "#686868",
    "editorBracketHighlight.foreground3": "#686868",
    "editorBracketHighlight.foreground4": "#686868",
    "editorBracketHighlight.foreground5": "#686868",
    "editorBracketHighlight.foreground6": "#686868",
    "editorBracketHighlight.unexpectedBracket.foreground": "#ff4258",
  })
  for (const rule of theme.tokenColors) {
    for (const scope of rule.scope) assert.match(scope, /^source\.blood [a-z.]+$/)
  }
  for (const selector of Object.keys(theme.semanticTokenColors)) {
    assert.match(selector, /^[a-zA-Z.]+:blood$/)
  }
})

test("TextMate resolves the Blood palette including nested punctuation and literal prefixes", async () => {
  const { styleAt } = await loadThemedGrammar(theme)
  const line = '@derive(Eq) pub fn run(name: str) { "Hi $name ${self.call(true, {id: 42})}" } // hi'
  const styles = [
    ["@", "function"],
    ["derive", "function"],
    ["Eq", "type"],
    ["pub", "keyword"],
    ["fn", "keyword"],
    ["run", "function"],
    ["name", "variable"],
    ["str", "type"],
    ["Hi", "literal"],
    ["$name", "literal"],
    ["${", "literal"],
    ["self", "keyword"],
    [".", "punctuation"],
    ["call", "function"],
    ["true", "keyword"],
    [",", "punctuation"],
    ["{id", "punctuation"],
    ["id:", "variable"],
    ["42", "literal"],
    ["})", "punctuation"],
    ['}"', "literal"],
    ["//", "punctuation", true],
  ]
  for (const [text, role, italic = false] of styles) {
    assert.deepEqual(styleAt(line, line.indexOf(text)), { foreground: colors[role], italic }, text)
  }
  for (const [source, role, italic = false] of [
    ["let label = false", "keyword"],
    ["false", "keyword"],
    ["/// note", "punctuation", true],
    ["+ 2", "punctuation"],
    ["@#abcd", "function"],
    ['fmt"x"', "function"],
    ['r##"raw"##', "literal"],
    ['b"one"', "literal"],
    ['c"one"', "literal"],
    ["'🩸'", "literal"],
    ["0xFFu32", "literal"],
    ["f64", "type"],
    ["Package {}", "type"],
  ]) {
    assert.deepEqual(styleAt(source, 0), { foreground: colors[role], italic }, source)
  }
  const variant = "Option.Some(3)"
  assert.equal(styleAt(variant, variant.indexOf("Some")).foreground, colors.type)
})

test("semantic selectors cover the Blood server legend and readonly declarations", () => {
  assert.equal(theme.semanticHighlighting, true)
  const semantic = theme.semanticTokenColors
  for (const [role, types] of Object.entries({
    variable: ["namespace", "parameter", "property", "variable"],
    type: [
      "type",
      "struct",
      "interface",
      "enum",
      "enumMember",
      "typeParameter",
      "variable.readonly",
    ],
    keyword: ["keyword", "boolean"],
    function: ["function", "method", "decorator"],
    literal: ["number", "string", "macro"],
    punctuation: ["operator"],
  })) {
    for (const type of types) assert.equal(semantic[`${type}:blood`], colors[role], type)
  }
  assert.deepEqual(semantic["comment:blood"], { foreground: colors.punctuation, italic: true })
})
