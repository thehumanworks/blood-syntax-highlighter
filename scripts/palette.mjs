// Blood's regular home-page code colors, sampled 2026-12-31.
// https://blood-lang.org/assets/Home.9035b995e687.css
// The red backdrop on marked words is an annotation, not a token category.
export const colors = {
  background: "#0a0a0a",
  keyword: "#dc1f3a",
  variable: "#e3e1dd",
  type: "#a8a195",
  function: "#ffffff",
  literal: "#d1bc8c",
  punctuation: "#686868",
  warning: "#ff4258",
}

// Group by visual role without changing the parser's public capture names.
export const roles = {
  attribute: "function",
  boolean: "keyword",
  character: "literal",
  comment: "punctuation",
  "comment.documentation": "punctuation",
  constant: "type",
  constructor: "type",
  function: "function",
  "function.call": "function",
  keyword: "keyword",
  module: "variable",
  number: "literal",
  operator: "punctuation",
  property: "variable",
  "punctuation.bracket": "punctuation",
  "punctuation.delimiter": "punctuation",
  "punctuation.special": "literal",
  string: "literal",
  "string.escape": "literal",
  "string.special": "literal",
  "string.special.symbol": "literal",
  tag: "function",
  type: "type",
  "type.builtin": "type",
  variable: "variable",
  "variable.builtin": "keyword",
  "variable.parameter": "variable",
}

// Keep the crimson on white, and deepen the site's warm neutrals for legibility.
export const lightColors = {
  ...colors,
  background: "#ffffff",
  variable: "#292725",
  type: "#685f52",
  function: "#0a0a0a",
  literal: "#765a21",
}

function project(palette) {
  return Object.fromEntries(Object.entries(roles).map(([scope, role]) => [scope, palette[role]]))
}

export const theme = project(colors)
export const lightTheme = project(lightColors)
