// Preserve capture order. Zed and Neovim theme a few of the same roles differently.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

import { format } from "prettier"
import { cursorTheme } from "./cursor-theme.mjs"
import { nativeThemes, zedNames } from "./native-themes.mjs"
import { colors, lightColors, roles } from "./palette.mjs"
import { webTheme } from "./web-theme.mjs"

const check = process.argv.includes("--check")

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

for (const [path, text] of [
  ["lib/theme.css", webTheme(colors, lightColors, roles)],
  ["editors/cursor/blood-dark-color-theme.json", JSON.stringify(cursorTheme(colors))],
  ...nativeThemes(colors, roles),
]) {
  write(
    path,
    path.endsWith(".lua") ? text : await format(text, { filepath: path, printWidth: 100 }),
  )
}
