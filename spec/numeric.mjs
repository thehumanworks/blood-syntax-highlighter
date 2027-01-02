// Independent finite shape model for the compiler's numeric-word lexer.
// Based on compiler/syntax/parse/lex.blood (Blood 0.0.28 and 0.0.30).
// It checks lexical shape, not integer magnitude, inference or float rounding.
const integerSuffixes = new Set(["", "u8", "u16", "u32", "u64", "i8", "i16", "i32", "i64"])
const floatSuffixes = new Set(["f32", "f64"])

function validShape(word) {
  const radix =
    word[0] === "0"
      ? { b: "01", o: "01234567", x: "0123456789abcdef" }[word[1]?.toLowerCase()]
      : undefined
  let offset = radix ? 2 : 0
  const digits = radix ?? "0123456789"
  const digit = (c) => Boolean(c && digits.includes(c.toLowerCase()))
  let fractional = false
  function digitGroup() {
    if (!digit(word[offset])) return false
    offset++
    while (digit(word[offset]) || word[offset] === "_") offset++
    return true
  }
  if (!digitGroup()) return false
  if (!radix && word[offset] === "." && digit(word[offset + 1])) {
    if (word[offset - 1] === "_") return false
    offset++
    if (!digitGroup()) return false
    fractional = true
  }
  if (!radix && (word[offset] === "e" || word[offset] === "E")) {
    if (word[offset - 1] === "_") return false
    offset++
    if (word[offset] === "+" || word[offset] === "-") offset++
    if (!digitGroup()) return false
    fractional = true
  }
  const suffix = word.slice(offset)
  if (!radix && floatSuffixes.has(suffix)) return true
  return word[offset - 1] !== "_" && (fractional ? suffix === "" : integerSuffixes.has(suffix))
}

export function* numericWords() {
  const words = new Set()
  // Every short combination of digit classes, invalid characters and
  // underscores in each radix, with and without a suffix.
  function radixBodies(remaining, body = "") {
    if (remaining === 0) {
      for (const prefix of ["0b", "0o", "0x"])
        for (const suffix of ["", "u8", "f32", "g"]) words.add(prefix + body + suffix)
      return
    }
    for (const char of "012789fg_") radixBodies(remaining - 1, body + char)
  }
  for (let depth = 0; depth <= 3; depth++) radixBodies(depth)

  // Decimal point, exponent sign, separator and suffix boundaries compose.
  for (const integral of ["0", "1", "1_", "1__2", "0__", "123"])
    for (const fraction of ["", ".0", ".1_", ".1__2"])
      for (const exponent of ["", "e0", "E+1", "e-2", "e_3", "e-", "e+_2"])
        for (const suffix of ["", "f32", "f64", "u8", "i64", "f16", "g", "_"])
          words.add(integral + fraction + exponent + suffix)
  for (const word of words) yield { word, valid: validShape(word) }
}
