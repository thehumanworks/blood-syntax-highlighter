import { validate, type Highlight, type Scope } from "./types.js"

// Use the terminal's palette. Keep all SGR parameters independent of source text.
const palette = {
  comment: 90,
  "comment.documentation": 90,
  variable: 0,
  "variable.builtin": 95,
  "variable.parameter": 33,
  module: 36,
  property: 0,
  tag: 35,
  type: 33,
  "type.builtin": 33,
  function: 34,
  "function.call": 34,
  constructor: 33,
  attribute: 35,
  constant: 36,
  character: 32,
  number: 36,
  boolean: 36,
  string: 32,
  "string.escape": 95,
  "string.special": 95,
  "string.special.symbol": 95,
  keyword: 35,
  operator: 36,
  "punctuation.bracket": 0,
  "punctuation.delimiter": 0,
  "punctuation.special": 95,
} satisfies Record<Scope, 0 | 31 | 32 | 33 | 34 | 35 | 36 | 90 | 91 | 95>

const hazards = /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu

function quote(c: string): string {
  if (c === "\0") return "\\0"
  if (c === "\r") return "\\r"
  if (c === "\n") return "\\n"
  if (c === "\t") return "\\t"
  const code = c.charCodeAt(0)
  const hex = code.toString(16)
  return code < 128 ? "\\x" + hex.padStart(2, "0") : "\\u{" + hex.padStart(4, "0") + "}"
}

/** Keep file names and error messages on a single terminal line. */
export function diagnosticText(value: string): string {
  return value.replace(hazards, quote)
}

function paint(text: string, style: number): string {
  if (!text) return ""
  const safe = text.replace(hazards, (c) => (c === "\t" ? c : quote(c)))
  return style ? `\x1b[${style}m${safe}\x1b[0m` : safe
}

/** Render a validated highlight result. Control quoting also applies when color is off. */
export function renderAnsi(result: Highlight, options: { color?: boolean } = {}): string {
  validate(result)
  const { source, tokens } = result
  let output = ""
  for (const { scope, start, end } of tokens) {
    const style = options.color !== false && scope !== null ? palette[scope] : 0
    let from = start
    for (let i = start; i < end; ++i) {
      // Look across token edges so even a split CRLF stays contiguous and unstyled.
      if (source[i] === "\n" || (source[i] === "\r" && source[i + 1] === "\n")) {
        output += paint(source.slice(from, i), style) + source[i]
        from = i + 1
      }
    }
    output += paint(source.slice(from, end), style)
  }
  return output
}
