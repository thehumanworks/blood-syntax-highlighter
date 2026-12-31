// Independent specification. This deliberately slow oracle is test-only.
import assert from "node:assert/strict"
import { pathToFileURL } from "node:url"

export function expected(length, captures) {
  const nonempty = captures.filter(({ start, end }) => end > start)
  const points = new Set([0, length])
  for (const { start, end } of nonempty) {
    points.add(start)
    points.add(end)
  }
  const sorted = Array.from(points).sort((a, b) => a - b)
  return sorted.slice(1).map((end, index) => {
    const start = sorted[index]
    const candidates = nonempty.filter((c) => c.start <= start && end <= c.end)
    const [best] = candidates.sort(
      (a, b) => a.end - a.start - (b.end - b.start) || b.pattern - a.pattern,
    )
    return { start, end, scope: best?.scope ?? null }
  })
}

function* tuples(items, depth) {
  yield []
  if (depth === 0) return
  for (const tuple of tuples(items, depth - 1)) {
    for (const item of items) yield [...tuple, item]
  }
}

export function* cases() {
  for (let length = 0; length <= 4; length++) {
    const values = []
    for (let start = 0; start <= length; start++) {
      for (let end = start; end <= length; end++) {
        values.push({ start, end, scope: "variable", pattern: 0 })
        values.push({ start, end, scope: "function", pattern: 1 })
      }
    }
    for (const captures of tuples(values, 3)) {
      const crossing = captures.some((a) =>
        captures.some((b) => a.start < b.start && b.start < a.end && a.end < b.end),
      )
      yield { length, captures, crossing }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let valid = 0
  let invalid = 0
  for (const { length, captures, crossing } of cases()) {
    if (crossing) {
      invalid++
      continue
    }
    const tokens = expected(length, captures)
    assert.deepEqual(tokens, expected(length, captures.toReversed()))
    const boundaries = new Set([0, length])
    for (const { start, end } of captures) {
      if (start < end) boundaries.add(start).add(end)
    }
    assert.deepEqual(new Set([0, ...tokens.map((token) => token.end)]), boundaries)
    let cursor = 0
    for (const { start, end, scope } of tokens) {
      assert.equal(start, cursor)
      assert.ok(start < end && end <= length)
      for (let i = start; i < end; i++) {
        const active = captures.filter((c) => c.start <= i && i < c.end)
        if (active.length === 0) assert.equal(scope, null)
        for (const c of active) {
          const dominates = active.every((other) =>
            other.start === c.start && other.end === c.end
              ? other.pattern <= c.pattern
              : other.start <= c.start && c.end <= other.end,
          )
          if (dominates) assert.equal(scope, c.scope)
        }
      }
      cursor = end
    }
    assert.equal(cursor, length)
    valid++
  }
  console.log(`checked ${valid} laminar families, classified ${invalid} crossings`)
}
