// A bounded model for nested lexical modes. Events here are recognized
// delimiters, not raw text. The separate TextMate replay tests recognition.
import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"

const raw = ["raw0", "raw1", "raw2", "raw3"]
const literals = ["plain", "triple", "bytes", "c", ...raw]
const code = ["root", "hole", "brace", "splice", "paren"]
const openers = {
  plain: '"',
  triple: '"""',
  bytes: 'b"',
  c: 'c"',
  raw0: 'r"',
  raw1: 'r#"',
  raw2: 'r##"',
  raw3: 'r###"',
  hole: "${",
  brace: "{",
  splice: "$(",
  paren: "(",
}
const closers = {
  plain: '"',
  triple: '"""',
  bytes: '"',
  c: '"',
  raw0: '"',
  raw1: '"#',
  raw2: '"##',
  raw3: '"###',
  hole: "}",
  brace: "}",
  splice: ")",
  paren: ")",
}

// Construct the expected paths from the nesting relation, independently
// of the machine below. An omitted transition must fail an assertion.
const inCode = [...literals, "hole", "splice"]
const children = {
  root: inCode,
  hole: [...inCode, "brace"],
  brace: [...inCode, "brace"],
  splice: [...inCode, "paren"],
  paren: [...inCode, "paren"],
  plain: ["hole"],
  triple: ["hole"],
}

function* paths(stack = ["root"]) {
  yield stack
  if (stack.length === 6) return
  for (const child of children[stack.at(-1)] ?? []) {
    yield* paths([...stack, child])
  }
}

function enter(stack, event) {
  const top = stack.at(-1)
  if (literals.includes(top)) {
    if ((top === "plain" || top === "triple") && event === "hole") return [...stack, event]
    return stack
  }
  if (event === "brace" && top !== "hole" && top !== "brace") return stack
  if (event === "paren" && top !== "splice" && top !== "paren") return stack
  return [...stack, event]
}

function leave(stack, closer) {
  const top = stack.at(-1)
  if (top === "root") return stack
  const closes = raw.includes(top)
    ? closer.startsWith('"') && !closer.startsWith('""') && closer.length > raw.indexOf(top)
    : closer === closers[top]
  return closes ? stack.slice(0, -1) : stack
}

function classify(stack, word) {
  if (literals.includes(stack.at(-1))) return "string"
  if (word === "fn") return "keyword"
  if (word.startsWith("//")) return "comment"
  return "variable"
}

export function verifyModel() {
  const counts = Array(6).fill(0)
  for (const stack of paths()) {
    counts[stack.length - 1]++
    const top = stack.at(-1)
    for (const event of Object.keys(openers)) {
      const after = enter(stack, event)
      const pushes = children[top]?.includes(event) ?? false
      assert.deepEqual(after, pushes ? [...stack, event] : stack)
      if (pushes) assert.deepEqual(leave(after, closers[event]), stack)
    }
    // A raw terminator consumes just the required hashes. An extra hash
    // belongs to code after the string. A short candidate stays inside.
    if (raw.includes(top)) {
      for (let n = 0; n <= 4; n++) {
        const after = leave(stack, '"' + "#".repeat(n))
        assert.deepEqual(after, n >= closers[top].length - 1 ? stack.slice(0, -1) : stack)
      }
    }
    for (const [word, kind] of Object.entries({
      fn: "keyword",
      "//": "comment",
      "///": "comment",
      "r#fn": "variable",
    })) {
      assert.equal(classify(stack, word), code.includes(top) ? kind : "string")
    }
  }
  assert.deepEqual(counts, [1, 10, 24, 92, 324, 1156])
  return counts
}

/** Every opener is alone on a physical line, so that triple quotes are legal.
 * The markers probe lexical modes, including incomplete expressions and
 * malformed interpolation comments. They need not form a valid module. */
export function* witnesses() {
  for (const stack of paths()) {
    const frames = stack.slice(1)
    for (const tagged of stack.at(-1) === "triple" ? [false, true] : [false]) {
      const rows = []
      function markers(frame) {
        const isCode = code.includes(frame)
        rows.push(["fn", isCode ? "keyword" : "string"], ["//", isCode ? "comment" : "string"])
      }
      markers("root")
      for (const [i, frame] of frames.entries()) {
        if (tagged && i === frames.length - 1) {
          rows.push(['html.strict"""'], ['a "'])
        } else rows.push([openers[frame]])
        markers(frame)
      }
      for (let i = frames.length - 1; i >= 0; i--) {
        rows.push([closers[frames[i]]])
        markers(stack[i])
      }
      yield { stack, tagged, rows }
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const counts = verifyModel()
  console.log(`Cursor delimiter states by depth: ${counts.join(", ")}`)
}
