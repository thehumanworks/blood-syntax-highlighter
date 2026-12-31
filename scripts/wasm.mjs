import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const cli = "0.26.11"
const filename = "tree-sitter-blood.wasm"
const lock = "wasm-lock.json"

function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex")
}

function manifest(wasm) {
  const files = [
    "grammar.js",
    "tree-sitter.json",
    "src/parser.c",
    "src/scanner.c",
    "src/tree_sitter/parser.h",
  ]
  const inputs = Object.fromEntries(files.map((path) => [path, digest(readFileSync(path))]))
  return JSON.stringify({ treeSitter: cli, inputs, wasm: digest(wasm) }, null, 2) + "\n"
}

function verify(wasm) {
  if (manifest(wasm) !== readFileSync(lock, "utf8")) {
    throw new Error("Grammar or Wasm changed. Regenerate and run npm run build:wasm.")
  }
}

if (process.argv.includes("--verify")) {
  verify(readFileSync(filename))
} else {
  const version = execFileSync("tree-sitter", ["--version"], { encoding: "utf8" }).trim()
  if (version.split(" ")[1] !== cli)
    throw new Error(`Expected tree-sitter ${cli}, found ${version}`)
  const dir = mkdtempSync(join(tmpdir(), "blood-wasm-"))
  try {
    const path = join(dir, filename)
    execFileSync("tree-sitter", ["build", "--wasm", "-o", path], { stdio: "inherit" })
    const wasm = readFileSync(path)
    if (!WebAssembly.validate(wasm))
      throw new Error("Tree-sitter did not produce a valid Wasm module")
    if (process.argv.includes("--check")) {
      verify(wasm)
      if (!readFileSync(filename).equals(wasm))
        throw new Error("Committed Wasm differs from rebuild")
    } else {
      writeFileSync(filename, wasm)
      writeFileSync(lock, manifest(wasm))
    }
    console.log(`${filename}  ${digest(wasm)}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
