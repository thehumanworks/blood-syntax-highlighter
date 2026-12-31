import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import onig from "vscode-oniguruma"
import textmate from "vscode-textmate"

const defaultGrammar = new URL("../../editors/cursor/blood.tmLanguage.json", import.meta.url)
const wasm = createRequire(import.meta.url).resolve("vscode-oniguruma/release/onig.wasm")
let initialization

async function registryFor(path, theme) {
  initialization ??= readFile(wasm).then((bytes) => onig.loadWASM(bytes))
  await initialization
  const raw = JSON.parse(await readFile(path, "utf8"))
  assert.equal(raw.scopeName, "source.blood")
  return new textmate.Registry({
    theme,
    onigLib: Promise.resolve(onig),
    loadGrammar: async (scope) => (scope === raw.scopeName ? raw : null),
  })
}

/** Each registry reads its own grammar, including those extracted from packaged VSIX files. */
export async function loadGrammar(path = defaultGrammar) {
  const registry = await registryFor(path)
  const grammar = await registry.loadGrammar("source.blood")
  assert.ok(grammar)
  return grammar
}

/** Resolve actual token styles using VS Code's binary tokenizer. The two
 * editor colors become the default rule before language-specific rules. */
export async function loadThemedGrammar(theme, path = defaultGrammar) {
  const registry = await registryFor(path, {
    settings: [
      {
        settings: {
          foreground: theme.colors["editor.foreground"],
          background: theme.colors["editor.background"],
        },
      },
      ...theme.tokenColors,
    ],
  })
  const grammar = await registry.loadGrammar("source.blood")
  assert.ok(grammar)
  const colorMap = registry.getColorMap()
  function styleAt(line, offset) {
    assert.ok(offset >= 0 && offset < line.length)
    const row = grammar.tokenizeLine2(line, null, 1000)
    assert.ok(!row.stoppedEarly)
    for (let i = row.tokens.length - 2; i >= 0; i -= 2) {
      if (row.tokens[i] > offset) continue
      // vscode-textmate/src/encodedTokenAttributes.ts. The foreground is
      // a 9-bit color-map index at bit 15. FontStyle.Italic starts at bit 11.
      const metadata = row.tokens[i + 1]
      return {
        foreground: colorMap[(metadata >>> 15) & 0x1ff].toLowerCase(),
        italic: Boolean(metadata & (1 << 11)),
      }
    }
    assert.fail("No encoded token at offset " + offset)
  }
  return { grammar, styleAt }
}

/** Emit line-local spans in document UTF-16 offsets. Never expose the engine's synthetic LF. */
export function tokenize(grammar, source, { requireBalanced = false } = {}) {
  let state = textmate.INITIAL
  let offset = 0
  const spans = []
  for (const { index, 0: eol } of source.matchAll(/\r\n|[\r\n]|$/g)) {
    const line = source.slice(offset, index)
    const row = grammar.tokenizeLine(line, state, 1000)
    assert.ok(!row.stoppedEarly, `TextMate timeout at document offset ${offset}`)
    let next = 0
    for (const token of row.tokens) {
      if (token.startIndex >= line.length) continue
      assert.equal(token.startIndex, next)
      next = Math.min(line.length, token.endIndex)
      assert.ok(next > token.startIndex)
      spans.push({ start: offset + token.startIndex, end: offset + next, scopes: token.scopes })
    }
    assert.equal(next, line.length)
    state = row.ruleStack
    offset = index + eol.length
  }
  if (requireBalanced) assert.equal(state.depth, 1, "Open lexical frame at EOF")
  return spans
}

/** The innermost scope wins. An expression nested in a string can contain unstyled code. */
export function category(scopes) {
  const scope = scopes.at(-1)
  if (scope.startsWith("keyword.operator.")) return "operator"
  if (scope.startsWith("storage.type.string.")) return "string"
  if (/^(keyword|storage)\./.test(scope)) return "keyword"
  if (/^(entity\.name\.type|support\.type)\./.test(scope)) return "type"
  if (
    /^(entity\.name\.attribute|punctuation\.definition\.annotation|constant\.other\.pin)\./.test(
      scope,
    )
  )
    return "attribute"
  if (scope.startsWith("punctuation.")) return "punctuation"
  if (scope.startsWith("comment.")) return "comment"
  if (/^(string|constant\.character|variable\.interpolation)\./.test(scope)) return "string"
  if (scope.startsWith("constant.numeric.")) return "number"
  if (scope.startsWith("constant.language.")) return "boolean"
  if (scope.startsWith("entity.name.function.")) return "function"
  if (scope.startsWith("variable.other.property.")) return "property"
  if (scope.startsWith("variable.other.enummember.")) return "constructor"
  if (scope.startsWith("variable.")) return "variable"
  return null
}
