// Preserve capture order. Zed and Neovim theme a few of the same roles differently.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

const check = process.argv.includes("--check")
const zedNames = new Map([
  ["comment.documentation", "comment.doc"],
  ["variable.builtin", "variable.special"],
  ["function.call", "function"],
  ["module", "type"],
  ["character", "string"],
])

function write(path, text) {
  if (check) {
    if (readFileSync(path, "utf8") !== text) throw new Error(`Run npm run sync to update ${path}`)
    return
  }
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

const highlights = readFileSync("queries/highlights.scm", "utf8")
write("editors/nvim/queries/blood/highlights.scm", highlights)
const zed = "editors/zed/languages/blood"
write(
  `${zed}/highlights.scm`,
  highlights.replace(/@([\w.]+)/g, (capture, name) =>
    zedNames.has(name) ? "@" + zedNames.get(name) : capture,
  ),
)
for (const name of ["indents", "outline", "brackets"]) {
  write(`${zed}/${name}.scm`, readFileSync(`queries/${name}.scm`, "utf8"))
}
