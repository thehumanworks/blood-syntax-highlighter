import { LIGHT_THEME, THEME } from "./generated.js"
import { scopes, validate, type Highlight, type Scope } from "./types.js"

export type Palette = "ansi16" | "truecolor" | "light"

function foreground(hex: string): string {
  if (!/^#[0-9a-f]{6}$/.test(hex)) throw new Error("Invalid terminal theme color")
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return `\x1b[38;2;${rgb.join(";")}m`
}

// Leave neutral text in the terminal foreground so it works on light backgrounds too.
const fallback = new Map<string, string>([
  [THEME.keyword, "\x1b[31m"],
  [THEME.string, "\x1b[33m"],
  [THEME.comment, "\x1b[90m"],
])

// Construct the SGR sequences once. No parameter comes from source text.
const colors = new Map<Scope, Record<Palette, string>>()
for (const scope of scopes) {
  colors.set(scope, {
    ansi16: fallback.get(THEME[scope]) ?? "",
    truecolor: foreground(THEME[scope]),
    light: foreground(LIGHT_THEME[scope]),
  })
}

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

/** JSON stays machine-readable even when sent to a terminal. JSON.stringify
 * escapes C0 controls; also escape the remaining terminal hazards without
 * changing the decoded source or its UTF-16 offsets. */
export function jsonText(result: Highlight): string {
  validate(result)
  return JSON.stringify(result).replace(hazards, (c) => {
    return "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")
  })
}

function paint(text: string, style: string): string {
  if (!text) return ""
  const safe = text.replace(hazards, (c) => (c === "\t" ? c : quote(c)))
  return style ? `${style}${safe}\x1b[0m` : safe
}

/** Render a validated highlight result. Control quoting also applies when color is off. */
export function renderAnsi(
  result: Highlight,
  options: { color?: boolean; palette?: Palette } = {},
): string {
  validate(result)
  const { color = true, palette = "ansi16" } = options
  if (palette !== "ansi16" && palette !== "truecolor" && palette !== "light")
    throw new TypeError("Invalid terminal palette")
  const { source, tokens } = result
  let output = ""
  for (const { scope, start, end } of tokens) {
    let style = ""
    if (color && scope !== null) {
      const entry = colors.get(scope)
      if (!entry) throw new Error("Unmapped terminal theme color")
      style = entry[palette]
    }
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
