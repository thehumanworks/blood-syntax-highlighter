// A finite model of the sibling predicates and capture priorities. The tests
// separately compare the real queries with examples from these languages.
import assert from "node:assert/strict"

// Explore the entire product automaton, including self-loops. The visited
// state stores all information needed to process any remaining suffix.
function closure(initial, transition) {
  const pending = [initial]
  const visited = new Set()
  while (pending.length) {
    const state = pending.pop()
    const key = JSON.stringify(state)
    if (visited.has(key)) continue
    visited.add(key)
    pending.push(...transition(...state))
  }
  return visited.size
}

const comments = ["line_comment", "doc_comment"]

// Start immediately after a candidate function name. A declaration continues
// with dot/name pairs and ends with a header. Comments can appear anywhere.
// Track the oracle (another name displaced the candidate), the query (a later
// direct dot) and the grammar state (a dot still needs its name) independently.
function* declaration(replaced, seenDot, needsName) {
  const next = needsName ? ["identifier", "raw_identifier"] : [".", "parameters", "type_parameters"]
  for (const child of [...comments, ...next]) {
    if (child === "parameters" || child === "type_parameters") {
      assert.equal(!seenDot, !replaced)
    } else if (comments.includes(child)) {
      yield [replaced, seenDot, needsName]
    } else if (child === ".") {
      yield [replaced, true, true]
    } else {
      yield [true, seenDot, false]
    }
  }
}

// Compare the oracle's count of earlier names with the query's anchors.
// A base has no previous named sibling. A property has the first segment
// somewhere to its left, even when its immediate neighbor is a comment.
function* path(count, first, previous) {
  for (const child of ["path_segment", ...comments]) {
    const name = child === "path_segment"
    if (!count && !name) continue
    if (name) {
      assert.equal(previous === null, count === 0)
      assert.equal(first === "path_segment", count > 0)
    }
    yield [Math.min(2, count + Number(name)), first ?? child, child]
  }
}

// Every triple of priorities has an order-preserving embedding into 0..2.
// A pattern has just one capture name, so tied priorities are interchangeable.
function winner(a, b) {
  return a > b ? a : b
}
const ranks = [0, 1, 2]
for (const a of ranks) {
  assert.equal(winner(a, a), a)
  for (const b of ranks) {
    assert.equal(winner(a, b), winner(b, a))
    for (const c of ranks) {
      assert.equal(winner(winner(a, b), c), winner(a, winner(b, c)))
    }
  }
}

// Distinct nonempty leaf intervals split at two children of their lowest
// common ancestor. Check the local separation step under containment, using
// at most eight ordered endpoint ranks for the four intervals. Equal leaf
// intervals are covered by the priority law above.
const spans = []
for (let left = 0; left < 8; left++) {
  for (let right = left + 1; right < 8; right++) spans.push([left, right])
}
let cases = 0
for (const [a, b] of spans) {
  for (const [c, d] of spans) {
    if (b > c) continue
    for (const [i, j] of spans) {
      if (i < a || j > b) continue
      for (const [k, l] of spans) {
        if (k < c || l > d) continue
        assert.ok(j <= k)
        cases++
      }
    }
  }
}

assert.equal(closure([false, false, false], declaration), 4)
assert.equal(closure([0, null, null], path), 7)
assert.equal(cases, 1287)
console.log(
  `Query checks passed for 11 sibling states, 27 priority triples and ${cases} interval cases`,
)
