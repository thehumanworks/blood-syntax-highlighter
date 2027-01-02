import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { category, loadThemedGrammar, tokenize } from "../tests/cursor/textmate.mjs"

const root = join(import.meta.dirname, "..")
const source = join(root, "editors/cursor")
const buildDir = join(root, "dist/cursor")
const artifacts = join(root, "artifacts")
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"))
const manifest = readJson(join(source, "package.json"))
const id = `${manifest.publisher}.${manifest.name}`
const archive = join(artifacts, `${manifest.name}-${manifest.version}.vsix`)

function build() {
  assert.equal(manifest.version, readJson(join(root, "package.json")).version)
  mkdirSync(buildDir, { recursive: true })
  for (const file of [
    "package.json",
    "README.md",
    "blood.tmLanguage.json",
    "blood-dark-color-theme.json",
    "language-configuration.json",
  ]) {
    copyFileSync(join(source, file), join(buildDir, file))
  }
  copyFileSync(join(root, "LICENSE"), join(buildDir, "LICENSE.txt"))
  copyFileSync(join(root, "THIRD_PARTY_NOTICES.md"), join(buildDir, "THIRD_PARTY_NOTICES.md"))
}

async function pack() {
  build()
  const { createVSIX } = await import("@vscode/vsce")
  mkdirSync(artifacts, { recursive: true })
  await createVSIX({ cwd: buildDir, packagePath: archive, dependencies: false })
  console.log(`Created ${archive}`)
}

async function verify(dir) {
  const pkg = readJson(join(dir, "package.json"))
  assert.equal(`${pkg.publisher}.${pkg.name}`, id)
  assert.equal(pkg.version, manifest.version)
  assert.deepEqual(pkg.contributes, manifest.contributes)
  assert.ok(!pkg.main && !pkg.browser && !pkg.activationEvents)
  const [language] = pkg.contributes.languages
  const [definition] = pkg.contributes.grammars
  const [entry] = pkg.contributes.themes
  assert.equal(entry.label, "Blood Dark")
  assert.equal(entry.uiTheme, "vs-dark")
  const theme = readJson(join(dir, entry.path))
  assert.equal(theme.name, entry.label)
  assert.equal(language.id, "blood")
  assert.deepEqual(language.extensions, [".blood", ".🩸"])
  assert.equal(definition.language, language.id)
  assert.equal(definition.scopeName, "source.blood")
  assert.equal(readJson(join(dir, language.configuration)).comments.lineComment, "//")
  for (const file of [definition.path, language.configuration, entry.path]) {
    assert.deepEqual(readFileSync(join(dir, file)), readFileSync(join(source, file)))
  }
  assert.deepEqual(readFileSync(join(dir, "LICENSE.txt")), readFileSync(join(root, "LICENSE")))
  const credits = readFileSync(join(dir, "THIRD_PARTY_NOTICES.md"), "utf8")
  assert.equal(credits, readFileSync(join(root, "THIRD_PARTY_NOTICES.md"), "utf8"))
  assert.match(credits, /Copyright \(c\) 2026 Anomaly/)
  const { grammar, styleAt } = await loadThemedGrammar(theme, join(dir, definition.path))
  const text = '/// 🩸\r\nfn echo<T>(name: T) -> str { "Hi ${name}" }'
  const tokens = tokenize(grammar, text)
  const kindAt = (word) => {
    const index = text.indexOf(word)
    const token = tokens.find(({ start, end }) => start <= index && index < end)
    assert.ok(token, `Missing ${word}`)
    return category(token.scopes)
  }
  assert.equal(kindAt("🩸"), "comment")
  assert.equal(kindAt("fn"), "keyword")
  assert.equal(kindAt("echo"), "function")
  assert.equal(kindAt("Hi"), "string")
  assert.equal(kindAt("name}"), "variable")
  const invalid = "fn broken() { 0b102 r#123 }\nfn next() { 42 }"
  const recovered = tokenize(grammar, invalid)
  for (const word of ["0b102", "r#123"]) {
    const start = invalid.indexOf(word)
    const token = recovered.find((t) => t.start === start)
    assert.equal(token.end, start + word.length)
    assert.match(token.scopes.at(-1), /^invalid\.illegal\./)
  }
  assert.equal(category(recovered.find((t) => t.start === invalid.indexOf("42")).scopes), "number")
  const line = "fn safe() { true }"
  assert.equal(
    styleAt(line, line.indexOf("true")).foreground,
    theme.semanticTokenColors["keyword:blood"],
  )
  assert.equal(
    styleAt(line, line.indexOf("safe")).foreground,
    theme.semanticTokenColors["function:blood"],
  )
}

async function smoke(temp) {
  const listing = execFileSync("unzip", ["-Z1", archive], { encoding: "utf8" })
  const expected = [
    "[Content_Types].xml",
    "extension.vsixmanifest",
    "extension/package.json",
    "extension/readme.md",
    "extension/LICENSE.txt",
    "extension/THIRD_PARTY_NOTICES.md",
    "extension/language-configuration.json",
    "extension/blood.tmLanguage.json",
    "extension/blood-dark-color-theme.json",
  ]
  assert.deepEqual(listing.trim().split(/\r?\n/).sort(), expected.sort())
  execFileSync("unzip", ["-q", archive, "-d", temp])
  await verify(join(temp, "extension"))
  console.log(`Verified packaged ${id}@${manifest.version}`)
}

async function install(temp, executable) {
  const extensions = join(temp, "extensions")
  const env = {
    ...process.env,
    HOME: temp,
    XDG_CONFIG_HOME: join(temp, "config"),
    XDG_CACHE_HOME: join(temp, "cache"),
    XDG_DATA_HOME: join(temp, "share"),
  }
  // An integrated terminal can inherit an IPC connection or portable
  // configuration that redirects CLI commands to an existing profile.
  delete env.VSCODE_IPC_HOOK_CLI
  delete env.VSCODE_PORTABLE
  const cli = (...args) =>
    execFileSync(
      executable,
      ["--user-data-dir", join(temp, "data"), "--extensions-dir", extensions, ...args],
      {
        encoding: "utf8",
        timeout: 90_000,
        env,
      },
    )
  cli("--install-extension", archive)
  const installed = cli("--list-extensions", "--show-versions")
  assert.ok(installed.split(/\r?\n/).includes(`${id}@${manifest.version}`), installed)
  const entries = readdirSync(extensions).filter((file) => file.startsWith(`${id}-`))
  assert.equal(entries.length, 1)
  await verify(join(extensions, entries[0]))
  console.log(`Verified installed ${id}@${manifest.version} with ${executable}`)
}

const [command, executable = "code"] = process.argv.slice(2)
if (command === "build") build()
else if (command === "package") await pack()
else if (command === "smoke" || command === "install-smoke") {
  const temp = mkdtempSync(join(tmpdir(), "blood-vsix-"))
  try {
    await smoke(temp)
    if (command === "install-smoke") await install(temp, executable)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
} else {
  throw new Error("Usage: node scripts/cursor.mjs build|package|smoke|install-smoke [editor-cli]")
}
