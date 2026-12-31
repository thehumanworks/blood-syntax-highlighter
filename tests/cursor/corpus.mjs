// Standalone, serial corpus check. Keep only one source and one tokenized
// line live. Use the verbose API to validate offsets on every token.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { loadGrammar } from "./textmate.mjs"

const dir = process.argv[2]
if (!dir) throw new Error("Usage: node tests/cursor/corpus.mjs PATH_TO_BLOOD_CHECKOUT")
const paths = execFileSync("git", ["ls-files", "-z", "--", "*.blood", "*.🩸"], {
  cwd: dir,
  encoding: "utf8",
})
  .split("\0")
  .filter(Boolean)
assert.ok(paths.length > 0)
const grammar = await loadGrammar()
let lines = 0
let bytes = 0
let tokens = 0
let slowest = 0
const started = performance.now()
const cpu = process.cpuUsage()
for (const path of paths) {
  const source = readFileSync(join(dir, path), "utf8")
  bytes += Buffer.byteLength(source)
  let state = null
  for (const [i, line] of source.split(/\r\n?|\n/).entries()) {
    lines++
    const start = performance.now()
    const row = grammar.tokenizeLine(line, state, 1000)
    slowest = Math.max(slowest, performance.now() - start)
    assert.ok(!row.stoppedEarly, `Timeout at ${path}:${i + 1}`)
    let offset = 0
    for (const token of row.tokens) {
      if (token.startIndex >= line.length) continue
      assert.equal(token.startIndex, offset)
      offset = Math.min(line.length, token.endIndex)
      assert.ok(offset > token.startIndex)
      assert.ok(!(line.charCodeAt(offset) >= 0xdc00 && line.charCodeAt(offset) <= 0xdfff))
      tokens++
    }
    assert.equal(offset, line.length)
    state = row.ruleStack
  }
  assert.equal(state.depth, 1, `Open lexical frame at EOF in ${path}`)
}
const { user, system } = process.cpuUsage(cpu)
console.log({
  files: paths.length,
  bytes,
  lines,
  tokens,
  slowestLineMs: slowest,
  wallMs: performance.now() - started,
  cpuMs: (user + system) / 1000,
  maxRSSKiB: process.resourceUsage().maxRSS,
})
