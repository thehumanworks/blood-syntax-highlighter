// Run inside the extracted source package, after choosing its permanent path.
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const root = import.meta.dirname
const bundle = join(root, "grammar.bundle")
const repository = join(root, "grammar.git")
if (!existsSync(bundle)) throw new Error("Use prepare.mjs from the extracted blood-zed package.")

function git(...args) {
  return execFileSync("git", args, {
    cwd: root,
    env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    encoding: "utf8",
  }).trim()
}

const ref = "refs/heads/main"
const revision = git("bundle", "list-heads", bundle, ref).split(" ")[0]
if (!existsSync(repository))
  git(
    "-c",
    "init.defaultBranch=main",
    "clone",
    "--quiet",
    "--bare",
    "--template=",
    bundle,
    repository,
  )
if (git("--git-dir", repository, "rev-parse", "--verify", ref + "^{commit}") !== revision) {
  throw new Error("The local grammar differs from the bundle. Extract a fresh copy of the package.")
}

const path = join(root, "extension.toml")
const manifest = readFileSync(path, "utf8")
const grammar = /\[grammars\.blood\]\s+repository = "[^"]+"\s+rev = "[0-9a-f]{40}"\s*$/
if (!grammar.test(manifest)) throw new Error("Missing grammar pin in extension.toml")
const url = pathToFileURL(repository).href
const local = `[grammars.blood]\nrepository = "${url}"\nrev = "${revision}"\n`
writeFileSync(
  path,
  manifest.replace(grammar, () => local),
)
console.log(`Select this directory in Zed's Install Dev Extension dialog: ${root}`)
