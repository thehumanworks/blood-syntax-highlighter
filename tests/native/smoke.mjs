import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import {
  accessSync,
  constants,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { theme } from "../../scripts/palette.mjs"

const root = join(import.meta.dirname, "../..")
const home = realpathSync(mkdtempSync(join(tmpdir(), "Blood α #")))
const nvim = join(home, "data/nvim/site/pack/blood/start/blood")
const zed = join(home, "zed")
const language = "languages/blood"
const notices = ["LICENSE", "THIRD_PARTY_NOTICES.md"]
const env = {
  HOME: home,
  PATH: process.env.PATH,
  LANG: process.env.LANG || "en_US.UTF-8",
  XDG_DATA_HOME: join(home, "data"),
  XDG_CONFIG_HOME: join(home, "config"),
  XDG_CACHE_HOME: join(home, "cache"),
  XDG_STATE_HOME: join(home, "state"),
  XDG_CONFIG_DIRS: join(home, "config-dirs"),
  XDG_DATA_DIRS: join(home, "data-dirs"),
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
}

function run(program, args) {
  execFileSync(program, args, { cwd: home, env, stdio: "inherit", timeout: 120_000 })
}

function extract(archive, target, expected) {
  mkdirSync(target, { recursive: true })
  run("tar", ["-xzf", archive, "--strip-components=1", "-C", target])
  const files = readdirSync(target, { recursive: true }).filter((path) => {
    const entry = lstatSync(join(target, path))
    assert(entry.isFile() || entry.isDirectory(), path)
    return entry.isFile()
  })
  assert.deepEqual(files.sort(), [...notices, ...expected].sort())
  identical(target, root, notices)
}

function identical(tree, source, files) {
  for (const file of files) {
    assert(readFileSync(join(tree, file)).equals(readFileSync(join(source, file))), file)
  }
}

function checkZed() {
  const files = [
    "config.toml",
    "highlights.scm",
    "brackets.scm",
    "indents.scm",
    "outline.scm",
    "overrides.scm",
  ].map((name) => join(language, name))
  const themePath = "themes/blood-dark.json"
  const source = [
    "extension.toml",
    "prepare.mjs",
    "blood-dark/extension.toml",
    `blood-dark/${themePath}`,
    ...files,
  ]
  extract(join(root, "artifacts/blood-zed.tar.gz"), zed, ["grammar.bundle", ...source])
  identical(zed, join(root, "editors/zed"), source)
  const config = readFileSync(join(zed, language, "config.toml"), "utf8")
  assert.match(config, /^grammar = "blood"$/m)
  assert.match(config, /^path_suffixes = \["blood", "🩸"\]$/m)

  // Exercise a real shallow Git fetch, even on hosts without the registry CLI.
  run(process.execPath, [join(zed, "prepare.mjs")])
  const manifest = readFileSync(join(zed, "extension.toml"), "utf8")
  const pin = /\[grammars\.blood\]\s+repository = "([^"]+)"\s+rev = "([0-9a-f]{40})"/.exec(manifest)
  assert(pin, "missing grammar revision")
  assert.equal(fileURLToPath(pin[1]), join(zed, "grammar.git"))
  const checkout = join(home, "grammar")
  run("git", ["init", "-q", "-b", "main", "--template=", checkout])
  run("git", ["-C", checkout, "fetch", "-q", "--depth=1", pin[1], pin[2]])
  run("git", ["-C", checkout, "checkout", "-q", "--detach", pin[2]])
  identical(checkout, root, [
    ...notices,
    "src/parser.c",
    "src/scanner.c",
    ...readdirSync(join(root, "src/tree_sitter"))
      .filter((name) => name.endsWith(".h"))
      .map((name) => `src/tree_sitter/${name}`),
  ])

  if (!process.env.ZED_EXTENSION_CLI) {
    console.log(
      "Zed source and local checkout verified. Registry CLI unavailable, skipping Wasm build.",
    )
    return
  }
  assert(process.env.WASI_SDK_PATH, "Set WASI_SDK_PATH alongside ZED_EXTENSION_CLI")
  const scratch = join(home, "sdk")
  mkdirSync(scratch)
  const sdk = resolve(process.env.WASI_SDK_PATH)
  accessSync(join(sdk, "bin/clang"), constants.X_OK)
  symlinkSync(sdk, join(scratch, "wasi-sdk"))
  // Zed disallows combining language and theme features in a single extension.
  function compile(dir, name) {
    const output = join(home, name)
    mkdirSync(output)
    run(resolve(process.env.ZED_EXTENSION_CLI), [
      "--source-dir",
      dir,
      "--output-dir",
      output,
      "--scratch-dir",
      scratch,
    ])
    const compiled = join(output, "compiled")
    mkdirSync(compiled)
    run("tar", ["-xzf", join(output, "archive.tar.gz"), "-C", compiled])
    return compiled
  }
  const dark = join(zed, "blood-dark")
  identical(compile(dark, "theme"), dark, [themePath])
  const compiled = compile(zed, "language")
  identical(compiled, zed, files)
  const wasm = new WebAssembly.Module(readFileSync(join(compiled, "grammars/blood.wasm")))
  assert(WebAssembly.Module.exports(wasm).some((item) => item.name === "tree_sitter_blood"))
  console.log("Zed registry CLI validated both language and theme extensions.")
}

function checkNvim() {
  const name = `blood-nvim-${process.platform}-${process.arch}.tar.gz`
  const source = [
    "ftdetect/blood.lua",
    "ftplugin/blood.lua",
    "queries/blood/highlights.scm",
    "lua/blood/highlights.lua",
    "lua/blood/palette.lua",
  ]
  extract(join(root, "artifacts", name), nvim, ["parser/blood.so", ...source])
  identical(nvim, join(root, "editors/nvim"), source)
  const parser = readFileSync(join(nvim, "parser/blood.so"))
  assert.ok(!parser.includes(root), "Parser includes an absolute build directory")
  assert.ok(
    !parser.includes("/nix/store/"),
    "Parser pins dependencies to the build host's Nix store",
  )

  const fixture = readFileSync(join(root, "tests/queries/roles.json"), "utf8")
  writeFileSync(join(home, "roles.json"), fixture)
  const lines = JSON.parse(fixture).lines.map((line) => line.map(([, text]) => text).join(""))
  writeFileSync(join(home, "roles.blood"), lines.join("\r\n") + "\r\n")
  writeFileSync(join(home, "alias.🩸"), "/// π 🩸\nfn read() -> i64 { 1 }\n")
  writeFileSync(join(home, "package.blood"), 'Package { name: "demo" }\n')
  writeFileSync(join(home, "workspace.blood"), "Workspace { members: [] }\n")
  writeFileSync(join(home, "plain.txt"), "fn sample() {}\n")
  env.BLOOD_SMOKE = join(import.meta.dirname, "nvim.lua")
  // -l disables plugins. Use the normal startup path and require an explicit success marker.
  run("nvim", [
    "--headless",
    "-n",
    "-i",
    "NONE",
    "roles.blood",
    "-c",
    "lua dofile(vim.env.BLOOD_SMOKE)",
    "-c",
    "qa!",
  ])
  assert.equal(readFileSync(join(home, "passed"), "utf8"), "ok\n")
  writeFileSync(join(home, "theme.json"), JSON.stringify(theme))
  env.BLOOD_SMOKE = join(import.meta.dirname, "theme.lua")
  for (const mode of ["dark", "light", "off"]) {
    env.BLOOD_TEST_MODE = mode
    run("nvim", [
      "--headless",
      "-n",
      "-i",
      "NONE",
      "--cmd",
      "lua dofile(vim.env.BLOOD_SMOKE)",
      "roles.blood",
    ])
    assert.equal(readFileSync(join(home, "passed"), "utf8"), mode + "\n")
  }
  console.log("Neovim package, Blood Dark and both native highlight queries passed.")
}

try {
  checkZed()
  checkNvim()
} finally {
  rmSync(home, { recursive: true, force: true })
}
