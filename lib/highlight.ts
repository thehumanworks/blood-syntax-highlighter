import { Language, Parser, Query, type Tree } from "./web-tree-sitter.js"
import { HIGHLIGHTS } from "./generated.js"
import { partition, type Capture } from "./partition.js"
import { checkScope, checkSource, type Highlight, HighlightLimitError } from "./types.js"

export interface HighlightOptions {
  /** Cooperative parse and query deadline in milliseconds, excluding Wasm startup. Default 10,000. */
  readonly timeoutMs?: number
}

export interface Highlighter {
  /** Parse one source string synchronously. A syntax error returns a recoverable result. */
  highlight(source: string, options?: HighlightOptions): Highlight
  /** Release this parser. Repeated disposal is harmless. */
  dispose(): void
}

interface Runtime {
  language: Language
  query: Query
}

let loading: Promise<Runtime> | undefined

async function loadRuntime(): Promise<Runtime> {
  const url = new URL("./tree-sitter-blood.wasm", import.meta.url)
  const binary =
    url.protocol === "file:" ? await (await import("node:fs/promises")).readFile(url) : url.href
  await Parser.init()
  const language = await Language.load(binary)
  // Compiling queries is expensive. All calls in this realm are synchronous,
  // so a single private query can serve every parser for the runtime lifetime.
  return { language, query: new Query(language, HIGHLIGHTS) }
}

function parse(parser: Parser, query: Query, source: string, options: HighlightOptions): Highlight {
  checkSource(source)
  const timeout = options.timeoutMs ?? 10_000
  if (!Number.isFinite(timeout) || timeout <= 0)
    throw new RangeError("Expected a positive timeoutMs")
  const deadline = performance.now() + timeout
  let interrupted = false
  const progressCallback = () => (interrupted ||= performance.now() >= deadline)
  let tree: Tree | null = null
  try {
    tree = parser.parse(source, null, { progressCallback })
    if (!tree || progressCallback()) throw new HighlightLimitError("timeout")
    const root = tree.rootNode
    if (root.descendantCount > 524_288) throw new HighlightLimitError("density")

    // Web Tree-sitter can return partial matches on cancellation. Its captures()
    // binding does not reliably call the progress hook on this release.
    const matches = query.matches(root, { progressCallback, matchLimit: 4096 })
    if (progressCallback()) throw new HighlightLimitError("timeout")
    if (query.didExceedMatchLimit()) throw new HighlightLimitError("query")
    const captures: Capture[] = []
    for (const { patternIndex, captures: group } of matches) {
      for (const { name, node } of group) {
        checkScope(name)
        captures.push({
          start: node.startIndex,
          end: node.endIndex,
          pattern: patternIndex,
          scope: name,
        })
      }
    }
    return { source, tokens: partition(source, captures), hasErrors: root.hasError }
  } finally {
    tree?.delete()
    // An interrupted parser otherwise resumes the previous document.
    parser.reset()
  }
}

/** Load the shared runtime once and allocate an independent parser. */
export async function createHighlighter(): Promise<Highlighter> {
  const { language, query } = await (loading ??= loadRuntime().catch((error: unknown) => {
    loading = undefined
    throw error
  }))
  const parser = new Parser()
  try {
    parser.setLanguage(language)
  } catch (error) {
    parser.delete()
    throw error
  }

  let disposed = false
  return {
    highlight(source, options = {}) {
      if (disposed) throw new Error("Blood highlighter is disposed")
      return parse(parser, query, source, options)
    },
    dispose() {
      if (disposed) return
      disposed = true
      parser.delete()
    },
  }
}

/** Highlight a single snippet. For repeated work reuse createHighlighter(). */
export async function highlight(source: string, options?: HighlightOptions): Promise<Highlight> {
  checkSource(source)
  const highlighter = await createHighlighter()
  try {
    return highlighter.highlight(source, options)
  } finally {
    highlighter.dispose()
  }
}
