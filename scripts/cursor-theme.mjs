// Keep both selectors language-specific. A color theme changes the whole
// window, but its Blood rules need not style other languages' tokens.
export function cursorTheme(colors) {
  const tokenColors = []
  const semanticTokenColors = {}
  function role(name, color, scopes, types, italic = false) {
    const foreground = colors[color]
    tokenColors.push({
      name,
      scope: scopes.map((scope) => `source.blood ${scope}`),
      settings: italic ? { foreground, fontStyle: "italic" } : { foreground },
    })
    for (const type of types) {
      semanticTokenColors[`${type}:blood`] = italic ? { foreground, italic } : foreground
    }
  }

  role(
    "Keywords and booleans",
    "keyword",
    [
      "keyword.control",
      "keyword.other",
      "storage.modifier",
      "storage.type.blood",
      "constant.language",
      "variable.language",
    ],
    ["keyword", "boolean"],
  )
  role(
    "Namespaces, bindings and fields",
    "variable",
    ["variable", "meta.embedded"],
    ["namespace", "variable", "parameter", "property"],
  )
  role(
    "Types, constants and variants",
    "type",
    ["entity.name.type", "support.type", "variable.other.enummember"],
    [
      "class",
      "type",
      "struct",
      "interface",
      "enum",
      "typeParameter",
      "enumMember",
      "variable.readonly",
    ],
  )
  role(
    "Functions, tags and annotations",
    "function",
    [
      "entity.name.function",
      "entity.name.attribute",
      "punctuation.definition.annotation",
      "constant.other.pin",
    ],
    ["function", "method", "decorator"],
  )
  role(
    "Strings, characters and numbers",
    "literal",
    [
      "string",
      "storage.type.string",
      "constant.character",
      "constant.numeric",
      "variable.interpolation",
      "punctuation.section.embedded",
    ],
    ["string", "number", "macro"],
  )
  role(
    "Operators and punctuation",
    "punctuation",
    ["keyword.operator", "punctuation"],
    ["operator"],
  )
  role("Comments", "punctuation", ["comment"], ["comment"], true)

  // Bracket pair colorization runs after the tokenizer. Keep all nesting
  // levels consistent with punctuation while this theme is selected.
  const brackets = {}
  for (let level = 1; level <= 6; level++) {
    brackets[`editorBracketHighlight.foreground${level}`] = colors.punctuation
  }
  return {
    name: "Blood Dark",
    type: "dark",
    colors: {
      "editor.background": colors.background,
      "editor.foreground": colors.variable,
      ...brackets,
      "editorBracketHighlight.unexpectedBracket.foreground": colors.warning,
    },
    tokenColors,
    semanticHighlighting: true,
    semanticTokenColors,
  }
}
