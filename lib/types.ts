/** Maximum input size in UTF-16 code units. */
export const MAX_SOURCE_LENGTH = 1_048_576

/** The capture names in the shared Blood highlight query. */
export const scopes = Object.freeze([
  "attribute",
  "boolean",
  "character",
  "comment",
  "comment.documentation",
  "constant",
  "constructor",
  "function",
  "function.call",
  "keyword",
  "module",
  "number",
  "operator",
  "property",
  "punctuation.bracket",
  "punctuation.delimiter",
  "punctuation.special",
  "string",
  "string.escape",
  "string.special",
  "string.special.symbol",
  "tag",
  "type",
  "type.builtin",
  "variable",
  "variable.builtin",
  "variable.parameter",
] as const)

export type Scope = (typeof scopes)[number]

/** A half-open UTF-16 range. A null scope marks unstyled source, including whitespace. */
export interface Token {
  readonly start: number
  readonly end: number
  readonly scope: Scope | null
}

export interface Highlight {
  readonly source: string
  readonly tokens: readonly Token[]
  /** True when Tree-sitter recovered from a syntax error. This is not a compiler check. */
  readonly hasErrors: boolean
}

export class HighlightLimitError extends RangeError {
  constructor(readonly reason: "size" | "density" | "timeout" | "query") {
    super(`Blood highlighting exceeded the ${reason} limit`)
    this.name = "HighlightLimitError"
  }
}

const names: ReadonlySet<string> = new Set(scopes)

export function checkScope(name: string): asserts name is Scope {
  if (!names.has(name)) throw new TypeError("Unknown Blood highlight scope")
}

export function checkSource(source: string): void {
  if (typeof source !== "string") throw new TypeError("Expected a string")
  if (source.length > MAX_SOURCE_LENGTH) throw new HighlightLimitError("size")
  if (/[\uD800-\uDFFF]/u.test(source)) throw new TypeError("Unpaired UTF-16 surrogate")
}

// Given a well-formed input, only a low surrogate can be inside a scalar.
export function checkBoundary(source: string, offset: number): void {
  const unit = source.charCodeAt(offset)
  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > source.length ||
    (unit >= 0xdc00 && unit <= 0xdfff)
  ) {
    throw new RangeError("Invalid Blood token boundary")
  }
}

export function validate({ source, tokens }: Highlight): void {
  checkSource(source)
  let cursor = 0
  for (const { start, end, scope } of tokens) {
    if (scope !== null) checkScope(scope)
    checkBoundary(source, end)
    if (start !== cursor || end <= start) throw new RangeError("Non-contiguous Blood tokens")
    cursor = end
  }
  if (cursor !== source.length) throw new RangeError("Incomplete Blood tokens")
}
