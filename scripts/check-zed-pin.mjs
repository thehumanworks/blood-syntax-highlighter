import { execFileSync } from "node:child_process"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

const root = join(import.meta.dirname, "..")
const manifest = readFileSync(join(root, "editors/zed/extension.toml"), "utf8")
const pin = /\[grammars\.blood\]\s+repository = "([^"]+)"\s+rev = "([0-9a-f]{40})"\s*$/.exec(
  manifest,
)
if (!pin || pin[1] !== "https://github.com/thehumanworks/blood-syntax-highlighter") {
  throw new Error("Expected a full Git revision for this repository in editors/zed/extension.toml")
}
const rev = pin[2]
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim()
if (git("cat-file", "-t", rev) !== "commit") throw new Error("Invalid Zed grammar commit")
const headers = readdirSync(join(root, "src/tree_sitter"))
  .filter((file) => file.endsWith(".h"))
  .map((file) => `src/tree_sitter/${file}`)
  .sort()
const pinned = git("ls-tree", "-r", "--name-only", rev, "--", "src/tree_sitter")
  .split("\n")
  .filter((file) => file.endsWith(".h"))
  .sort()
if (!headers.includes("src/tree_sitter/parser.h") || headers.join("\n") !== pinned.join("\n")) {
  throw new Error("Generated Tree-sitter headers differ from Zed's pinned grammar")
}
for (const path of ["src/parser.c", "src/scanner.c", ...headers]) {
  if (git("rev-parse", `${rev}:${path}`) !== git("hash-object", "--no-filters", path)) {
    throw new Error(`Zed's pinned grammar differs in ${path}. Update editors/zed/extension.toml.`)
  }
}
console.log(`Zed grammar sources match ${rev}`)
