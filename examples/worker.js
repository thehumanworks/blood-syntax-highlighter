import { createHighlighter, renderHtml } from "./js/index.js"

let highlighter
self.onmessage = async ({ data: { id, source } }) => {
  try {
    highlighter ??= await createHighlighter()
    const result = highlighter.highlight(source, { timeoutMs: 4000 })
    const count = result.tokens.filter(({ scope }) => scope !== null).length
    self.postMessage({ id, html: renderHtml(result), count, hasErrors: result.hasErrors })
  } catch (error) {
    self.postMessage({ id, error: error.message })
  }
}
