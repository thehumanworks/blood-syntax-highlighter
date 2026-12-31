import { type Highlight, scopes, validate } from "./types.js"

const classes = new Map(scopes.map((name) => [name, "blood-" + name.replaceAll(".", "-")]))
const escapes = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
  ["'", "&#39;"],
  ["\r", "&#13;"],
  ["\0", "\ufffd"],
])

/** Produce an escaped HTML fragment for a code element. U+0000 displays as U+FFFD. */
export function renderHtml(result: Highlight): string {
  validate(result)
  const { source, tokens } = result
  let html = ""
  for (const { start, end, scope } of tokens) {
    const text = source.slice(start, end).replace(/[&<>"'\r\0]/g, (c) => escapes.get(c) ?? c)
    const name = scope && classes.get(scope)
    html += name ? `<span class="${name}">${text}</span>` : text
  }
  return html
}
