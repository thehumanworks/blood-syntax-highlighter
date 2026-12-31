import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const artifacts = "artifacts"
const pkg = JSON.parse(readFileSync("package.json", "utf8"))
mkdirSync(artifacts, { recursive: true })
const [packed] = JSON.parse(
  execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", artifacts], {
    encoding: "utf8",
  }),
)
const web = "blood-web.tar.gz"
execFileSync(
  "tar",
  [
    "-czf",
    join(artifacts, web),
    "-C",
    "dist",
    "index.html",
    "demo.css",
    "demo.js",
    "worker.js",
    "js",
  ],
  { env: { ...process.env, COPYFILE_DISABLE: "1" } },
)
const files = [
  packed.filename,
  web,
  "blood-zed.tar.gz",
  `blood-nvim-${process.platform}-${process.arch}.tar.gz`,
  `blood-syntax-highlighter-${pkg.version}.vsix`,
]
const manifest = files
  .sort()
  .map((file) => {
    const bytes = readFileSync(join(artifacts, file))
    const hash = createHash("sha256").update(bytes).digest("hex")
    return `${hash}  ${file}\n`
  })
  .join("")
writeFileSync(join(artifacts, "SHA256SUMS"), manifest)
console.log(manifest)
