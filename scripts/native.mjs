import { execFileSync, spawnSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"

const root = join(import.meta.dirname, "..")
const licenses = ["LICENSE", "THIRD_PARTY_NOTICES.md"]
const targets = process.argv.slice(2)
if (targets.length === 0) targets.push("nvim", "zed")
if (!targets.every((target) => ["nvim", "zed"].includes(target))) {
  throw new Error("Usage: node scripts/native.mjs [nvim] [zed]")
}

function copy(from, to, files) {
  for (const file of files) {
    const dest = join(to, file)
    mkdirSync(dirname(dest), { recursive: true })
    copyFileSync(join(from, file), dest)
  }
}

function nvim(out) {
  copy(join(root, "editors/nvim"), out, [
    "ftdetect/blood.lua",
    "ftplugin/blood.lua",
    "lua/blood/highlights.lua",
    "lua/blood/palette.lua",
    "queries/blood/highlights.scm",
  ])
  mkdirSync(join(out, "parser"))
  const cc = process.env.CC || "cc"
  const env = { ...process.env }
  if (process.platform === "linux") {
    // Nix compiler wrappers can bake their host's store into ELF RUNPATH.
    // New wrappers read a target-qualified variable instead of the plain one.
    env.NIX_DONT_SET_RPATH = "1"
    const target = spawnSync(cc, ["-dumpmachine"], { encoding: "utf8" })
    if (target.status === 0 && /^[a-zA-Z0-9_.-]+$/.test(target.stdout.trim())) {
      env["NIX_DONT_SET_RPATH_" + target.stdout.trim().replaceAll("-", "_")] = "1"
    }
  }
  execFileSync(
    cc,
    [
      "-O2",
      "-fPIC",
      process.platform === "darwin" ? "-bundle" : "-shared",
      "-Isrc",
      "src/parser.c",
      "src/scanner.c",
      "-o",
      join(out, "parser/blood.so"),
    ],
    { cwd: root, env, stdio: "inherit" },
  )
  return `blood-nvim-${process.platform}-${process.arch}.tar.gz`
}

function zed(out, stage) {
  copy(join(root, "editors/zed"), out, [
    "extension.toml",
    "blood-dark/extension.toml",
    "blood-dark/themes/blood-dark.json",
    "prepare.mjs",
    "languages/blood/config.toml",
    "languages/blood/brackets.scm",
    "languages/blood/highlights.scm",
    "languages/blood/indents.scm",
    "languages/blood/outline.scm",
    "languages/blood/overrides.scm",
  ])

  // Zed fetches each parser from Git. Keep the source snapshot independent of
  // the build host's history, identity, signing configuration and hooks.
  const grammar = join(stage, "grammar")
  const headers = readdirSync(join(root, "src/tree_sitter")).filter((name) => name.endsWith(".h"))
  copy(root, grammar, [
    ...licenses,
    "src/parser.c",
    "src/scanner.c",
    ...headers.map((name) => `src/tree_sitter/${name}`),
  ])
  const env = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }
  for (const role of ["AUTHOR", "COMMITTER"]) {
    env[`GIT_${role}_NAME`] = "Blood Syntax Highlighter"
    env[`GIT_${role}_EMAIL`] = "build@example.invalid"
    env[`GIT_${role}_DATE`] = "2000-01-01T00:00:00Z"
  }
  const git = (...args) => execFileSync("git", args, { cwd: grammar, env, stdio: "inherit" })
  git("init", "-q", "-b", "main", "--template=", "--object-format=sha1")
  git("add", "--chmod=-x", ".")
  git("commit", "-q", "-m", "Blood parser sources")
  const bundle = join(out, "grammar.bundle")
  git("bundle", "create", bundle, "main")
  git("bundle", "verify", bundle)
  return "blood-zed.tar.gz"
}

for (const target of targets) {
  const dist = join(root, "dist")
  const artifacts = join(root, "artifacts")
  mkdirSync(dist, { recursive: true })
  mkdirSync(artifacts, { recursive: true })
  const stage = mkdtempSync(join(dist, ".native-"))
  try {
    const out = join(stage, target)
    copy(root, out, licenses)
    const name = target === "nvim" ? nvim(out) : zed(out, stage)
    const archive = join(stage, name)
    execFileSync("tar", ["-czf", archive, "-C", stage, target], {
      env: { ...process.env, COPYFILE_DISABLE: "1" },
    })
    const dest = join(dist, target)
    rmSync(dest, { recursive: true, force: true })
    renameSync(out, dest)
    renameSync(archive, join(artifacts, name))
    console.log(`Built dist/${target} and artifacts/${name}`)
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
