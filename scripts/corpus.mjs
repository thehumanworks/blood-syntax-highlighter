// Check real files against both engines. Detailed common classifications are
// assertions in tests/compatibility.test.mjs. This census measures differences
// between a lexical stack and syntactic roles without assuming they are equal.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createHighlighter } from "../dist/js/index.js"
import { validate } from "../dist/js/types.js"
import { category, loadGrammar, tokenize } from "../tests/cursor/textmate.mjs"

const revision = "c3b7430d145ebedb7248e0b92a86780d14c8c211"
const cwd = process.argv.slice(2).find((arg) => arg !== "--sample") ?? process.env.BLOOD_SRC
if (!cwd) throw new Error("Supply the Blood 0.0.28 checkout as BLOOD_SRC or a path argument")
const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" })
if (git("rev-parse", "HEAD").trim() !== revision) throw new Error(`Expected Blood ${revision}`)
git("diff", "--exit-code", "HEAD", "--", "*.blood", "*.🩸")
const files = git("ls-files", "-z", "*.blood", "*.🩸").split("\0").filter(Boolean)
if (files.length !== 6800) throw new Error(`Unexpected Blood file count ${files.length}`)
const sample = process.argv.includes("--sample")
const selected = sample ? files.filter((_, i) => i % 100 === 0) : files
const tm = await loadGrammar()
const h = await createHighlighter()
const started = performance.now()
const counts = {
  files: 0,
  bytes: 0,
  treeTokens: 0,
  textMateTokens: 0,
  unstyled: 0,
  disagreements: 0,
  errors: 0,
}
const agreements = new Map()
const gaps = new Map()
const decode = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

function add(map, key) {
  map.set(key, (map.get(key) ?? 0) + 1)
}

function compare(path, result, lexical) {
  let j = 0
  for (const { start, end, scope } of result.tokens) {
    if (scope === null) {
      const gap = result.source.slice(start, end).trim()
      if (gap) {
        counts.unstyled++
        add(gaps, gap.slice(0, 16))
      }
      continue
    }
    const kind = scope.split(".")[0]
    if (!["keyword", "boolean", "number", "operator", "comment"].includes(kind)) continue
    while (j < lexical.length && lexical[j].end <= start) j++
    const current = lexical[j]
    const other = current && current.start <= start ? category(current.scopes) : null
    add(agreements, `${kind} / ${other ?? "unclassified"}`)
    if (kind !== other) {
      if (counts.disagreements++ < 20) {
        const line = result.source.slice(0, start).split(/\r\n?|\n/).length
        const token = result.source.slice(start, Math.min(end, start + 32))
        console.error(JSON.stringify({ path, line, token, expected: kind, actual: other }))
      }
    }
  }
}

try {
  for (const path of selected) {
    const bytes = readFileSync(join(cwd, path))
    const source = decode.decode(bytes)
    counts.files++
    counts.bytes += bytes.length
    try {
      const result = h.highlight(source, { timeoutMs: 60_000 })
      validate(result)
      if (result.hasErrors) throw new Error("Unexpected syntax errors")
      const spans = tokenize(tm, source, { requireBalanced: true })
      counts.treeTokens += result.tokens.length
      counts.textMateTokens += spans.length
      compare(path, result, spans)
    } catch (error) {
      counts.errors++
      console.error(JSON.stringify({ path, message: error.message }))
    }
    if (counts.files % 200 === 0) {
      console.log(`${counts.files} files in ${Math.round((performance.now() - started) / 1000)}s`)
    }
  }
} finally {
  h.dispose()
}
console.log(
  JSON.stringify(
    {
      ...counts,
      seconds: Math.round((performance.now() - started) / 1000),
      maxRssKiB: process.resourceUsage().maxRSS,
      categoriesAtTokenStarts: Object.fromEntries([...agreements].sort()),
      mostCommonGaps: [...gaps].sort((a, b) => b[1] - a[1]).slice(0, 10),
    },
    null,
    2,
  ),
)
if (counts.errors || counts.disagreements || counts.unstyled) process.exitCode = 1
