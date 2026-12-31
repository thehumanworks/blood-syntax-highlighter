import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { nativeThemes } from "../../scripts/native-themes.mjs"
import { colors, roles } from "../../scripts/palette.mjs"

test("Blood Dark matches every projected Zed capture", () => {
  const family = JSON.parse(readFileSync("editors/zed/blood-dark/themes/blood-dark.json", "utf8"))
  const [{ name, appearance, style }] = family.themes
  assert.equal(name, "Blood Dark")
  assert.equal(appearance, "dark")
  assert.equal(style["editor.background"], "#0a0a0a")
  assert.equal(style["editor.foreground"], "#e3e1dd")
  const query = readFileSync("editors/zed/languages/blood/highlights.scm", "utf8")
  const names = new Set([...query.matchAll(/@([\w.]+)/g)].map((match) => match[1]))
  assert.deepEqual(new Set(Object.keys(style.syntax)), names)
  for (const [color, scopes] of [
    ["#dc1f3a", "keyword boolean variable.special"],
    ["#e3e1dd", "variable property variable.parameter"],
    ["#a8a195", "type type.builtin constructor constant"],
    ["#ffffff", "function tag attribute"],
    [
      "#d1bc8c",
      "string string.special string.special.symbol string.escape number punctuation.special",
    ],
    ["#686868", "comment comment.doc operator punctuation.bracket punctuation.delimiter"],
  ]) {
    for (const scope of scopes.split(" ")) {
      assert.equal(style.syntax[scope].color, color, scope)
      assert.equal(
        style.syntax[scope].font_style,
        scope.startsWith("comment") ? "italic" : undefined,
      )
      names.delete(scope)
    }
  }
  assert.equal(names.size, 0)
})

test("theme generation rejects an ambiguous merged Zed capture", () => {
  assert.throws(
    () => nativeThemes(colors, { ...roles, "function.call": "punctuation" }),
    /@function combines incompatible colors/,
  )
})
