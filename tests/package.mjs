import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { verifyBrowsers } from "./browser.mjs"

const pkg = JSON.parse(readFileSync("package.json", "utf8"))
const file = resolve(`artifacts/thehumanworks-blood-syntax-highlighter-${pkg.version}.tgz`)
const cwd = mkdtempSync(join(tmpdir(), "blood 🩸 # "))
const env = { ...process.env, HOME: cwd, npm_config_cache: join(cwd, "npm-cache") }
delete env.NODE_PATH
const run = (cmd, args) => execFileSync(cmd, args, { cwd, env, encoding: "utf8" })
try {
  writeFileSync(join(cwd, "package.json"), JSON.stringify({ private: true, type: "module" }))
  run("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", file])
  const check = `
import { highlight, renderHtml, renderAnsi } from "${pkg.name}"
const result = await highlight("pub fn start() {}")
if (renderAnsi(result, {color:false}) !== result.source) throw new Error("ANSI changed source")
if (!renderHtml(result).includes('class="blood-function">start')) throw new Error("No HTML highlight")
`
  writeFileSync(join(cwd, "check.mts"), check)
  writeFileSync(join(cwd, "check.mjs"), check)
  run(process.execPath, ["--disallow-code-generation-from-strings", "check.mjs"])
  run(process.execPath, [
    resolve("node_modules/typescript/bin/tsc"),
    "--module",
    "NodeNext",
    "--target",
    "ES2022",
    "--strict",
    "--noEmit",
    "check.mts",
  ])
  const installed = join(cwd, "node_modules", pkg.name)
  const example = run(process.execPath, [join(installed, "examples/highlight.mjs")])
  assert.ok(example.includes("blood-string-special"))
  assert.equal(
    run(join(cwd, "node_modules/.bin/blood-highlight"), ["--version"]).trim(),
    pkg.version,
  )
  console.log("Offline package passed ESM, TypeScript, bin and example checks")
  const web = join(cwd, "web")
  mkdirSync(web)
  run("tar", ["-xzf", resolve("artifacts/blood-web.tar.gz"), "-C", web])
  for (const path of [
    "js/index.js",
    "js/web-tree-sitter.wasm",
    "js/tree-sitter-blood.wasm",
    "js/theme.css",
    "js/THIRD_PARTY_NOTICES.md",
  ]) {
    assert.ok(readFileSync(join(web, path)).equals(readFileSync(join(installed, "dist", path))))
  }
  await verifyBrowsers(web)
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
