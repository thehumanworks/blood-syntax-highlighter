import { checkBoundary, type Scope, type Token } from "./types.js"

export interface Capture {
  start: number
  end: number
  scope: Scope
  pattern: number
}

/** Sweep one syntax tree's nested intervals. Takes ownership of the captures array. */
export function partition(source: string, captures: Capture[]): Token[] {
  captures.sort((a, b) => a.start - b.start || b.end - a.end || a.pattern - b.pattern)
  const tokens: Token[] = []
  const active: Capture[] = []
  let cursor = 0

  // The most specific active capture is on top. Pop all coincident ends
  // before opening another interval at that offset. See spec/check.py.
  function flush(until: number): void {
    while (cursor < until) {
      const winner = active.at(-1)
      const end = winner ? Math.min(winner.end, until) : until
      tokens.push({ start: cursor, end, scope: winner?.scope ?? null })
      cursor = end
      while (active.at(-1)?.end === cursor) active.pop()
    }
  }

  for (const capture of captures) {
    const { start, end } = capture
    checkBoundary(source, start)
    checkBoundary(source, end)
    if (start === end) continue
    flush(start)
    if (end < start || end > (active.at(-1)?.end ?? source.length)) {
      throw new RangeError("Invalid or crossing syntax tree spans")
    }
    active.push(capture)
  }
  flush(source.length)
  return tokens
}
