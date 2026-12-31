import { readFileSync, statSync } from "node:fs"
import { performance } from "node:perf_hooks"
import { createHighlighter, renderAnsi, renderHtml } from "../dist/js/index.js"

const start = performance.now()
const cpuStart = process.cpuUsage()
const h = await createHighlighter()
const coldMs = performance.now() - start
const cpu = process.cpuUsage(cpuStart)
const sample = readFileSync("examples/points.blood", "utf8")
const results = []

function measure(label, source, runs) {
  const durations = []
  const cpuTimes = []
  let result
  for (let i = 0; i <= runs; i++) {
    const start = performance.now()
    const initial = process.cpuUsage()
    result = h.highlight(source, { timeoutMs: 60000 })
    const used = process.cpuUsage(initial)
    if (i) {
      durations.push(performance.now() - start)
      cpuTimes.push((used.user + used.system) / 1000)
    }
  }
  durations.sort((a, b) => a - b)
  cpuTimes.sort((a, b) => a - b)
  const median = (values) => Number(values[Math.floor(values.length / 2)].toFixed(2))
  const renderStart = performance.now()
  const html = renderHtml(result)
  const ansi = renderAnsi(result)
  results.push({
    label,
    bytes: Buffer.byteLength(source),
    runs,
    medianMs: median(durations),
    medianCpuMs: median(cpuTimes),
    tokens: result.tokens.length,
    recovery: result.hasErrors,
    renderBothMs: Number((performance.now() - renderStart).toFixed(2)),
    htmlBytes: Buffer.byteLength(html),
    ansiBytes: Buffer.byteLength(ansi),
  })
}

try {
  measure("sample", sample, 101)
  measure("repeated sample", sample.repeat(100), 21)
  measure("large repeated sample", sample.repeat(500), 5)
  measure("unfinished raw literal", "fn f(){" + 'r##"a\n'.repeat(1280), 21)
} finally {
  h.dispose()
}
console.log(
  JSON.stringify(
    {
      node: process.version,
      platform: process.platform + "-" + process.arch,
      wasmBytes: statSync("dist/js/tree-sitter-blood.wasm").size,
      startMs: Number(coldMs.toFixed(2)),
      startCpuMs: Number(((cpu.user + cpu.system) / 1000).toFixed(2)),
      maxRssKiB: process.resourceUsage().maxRSS,
      results,
    },
    null,
    2,
  ),
)
