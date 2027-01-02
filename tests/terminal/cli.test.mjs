import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { highlight, scopes } from "../../dist/js/index.js"
import { MAX_SOURCE_LENGTH, validate } from "../../dist/js/types.js"
import { safeText } from "../../spec/terminal.mjs"

const cli = fileURLToPath(new URL("../../dist/js/cli.js", import.meta.url))
const fixture = "pub fn f() -> i64 { 42 }\n"
const baseEnv = { ...process.env }
for (const name of ["NO_COLOR", "FORCE_COLOR", "CLICOLOR", "CLICOLOR_FORCE", "COLORTERM"])
  delete baseEnv[name]

function run(
  args,
  { cwd, input = fixture, env = {}, status = 0, maxBuffer = MAX_SOURCE_LENGTH * 4 } = {},
) {
  const child = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    input,
    env: { ...baseEnv, ...env },
    timeout: 15000,
    maxBuffer,
    encoding: "utf8",
  })
  assert.ifError(child.error)
  assert.equal(child.status, status, child.stderr)
  if (status !== 0) {
    assert.equal(child.stdout, "")
    assert.match(child.stderr, /^blood-highlight: [^\n]+\n$/)
    assert.doesNotMatch(child.stderr.slice(0, -1), /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u)
    return child.stderr
  }
  assert.equal(child.stderr, "")
  return child.stdout
}

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), "blood highlight-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test("help, version and usage errors", () => {
  const manifest = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url)))
  assert.match(run(["--help"]), /Usage: blood-highlight/)
  assert.equal(run(["-V"]), manifest.version + "\n")
  assert.equal(run(["--version"]), manifest.version + "\n")
  for (const args of [
    ["--format"],
    ["--format=xml"],
    ["--format", "json\x1b[2J"],
    ["--color"],
    ["--color=green"],
    ["--palette"],
    ["--palette=256"],
    ["--palette", "truecolor\x1b[2J"],
    ["a", "b"],
    ["--\x1b[2J\u2028\r\n"],
  ]) {
    run(args, { status: 2 })
  }
})

test("read files and pipes, handle names after -- and preserve source boundaries", (t) => {
  const cwd = workspace(t)
  const file = "-name with spaces 🌕.blood"
  const input = "\uFEFF// 👩‍🔬\t\r\n" + fixture + "// end"
  writeFileSync(join(cwd, file), input)
  symlinkSync(file, join(cwd, "link"))
  assert.equal(run(["--", file], { cwd }), input)
  assert.equal(run(["link"], { cwd }), input)
  assert.equal(run(["-"], { input }), input)
  assert.equal(run([], { input: "" }), "")
  assert.equal(run([], { input: 'pub fn f( {"unfinished' }), 'pub fn f( {"unfinished')
})

test("plain and forced color honor CLI precedence and escape input", () => {
  const input = fixture + "// \x1b[5m\u202e\x07\u009b\0\r"
  assert.equal(run([], { input }), safeText(input))
  const output = run(["--no-color", "--color=always"], { env: { NO_COLOR: "1" }, input })
  assert.match(output, /\x1b\[31mpub\x1b\[0m/)
  assert.equal(output.replace(/\x1b\[\d+m/g, ""), safeText(input))
  const env = { FORCE_COLOR: "1" }
  assert.match(run([], { env }), /\x1b\[/)
  assert.equal(run(["--color", "always", "--no-color"], { env }), fixture)
  assert.equal(run([], { env: { FORCE_COLOR: "0", CLICOLOR_FORCE: "" } }), fixture)
})

test("palette selection does not override color policy", () => {
  const input = fixture + "// \x1b[38;2;0;0;0m\u202e\r\n"
  const rgb = run(["--color=always", "--palette=truecolor"], { input })
  assert.match(rgb, /^\x1b\[38;2;220;31;58mpub\x1b\[0m/)
  assert.match(rgb, /\x1b\[38;2;209;188;140m42\x1b\[0m/)
  assert.equal(rgb.replace(/\x1b\[[\d;]+m/g, ""), safeText(input))
  for (const hint of ["truecolor", "24bit", "TrueColor"]) {
    assert.equal(run(["--color=always"], { input, env: { COLORTERM: hint } }), rgb)
  }
  const env = { COLORTERM: "truecolor", FORCE_COLOR: "1" }
  const basic = run(["--palette", "ansi16"], { input, env })
  assert.match(basic, /^\x1b\[31mpub/)
  assert.doesNotMatch(basic, /\x1b\[(37|97)m/)
  const light = run(["--palette=light"], { input, env })
  assert.match(light, /\x1b\[38;2;10;10;10mf\x1b\[0m/)
  assert.match(light, /\x1b\[38;2;104;95;82mi64\x1b\[0m/)
  assert.match(light, /\x1b\[38;2;118;90;33m42\x1b\[0m/)
  assert.equal(light.replace(/\x1b\[[\d;]+m/g, ""), safeText(input))
  assert.equal(run(["--palette=ansi16", "--palette=auto"], { input, env }), rgb)
  assert.equal(run(["--color=always"], { input, env: { COLORTERM: "unknown" } }), basic)
  for (const palette of ["auto", "ansi16", "truecolor", "light"]) {
    assert.equal(run(["--no-color", "--palette=" + palette], { input, env }), safeText(input))
  }
  assert.equal(run(["--palette=truecolor"], { input }), safeText(input))
})

test("JSON mode emits the API result, never terminal controls or extra output", async (t) => {
  const cwd = workspace(t)
  const input = "\uFEFF// 🩸\x1b[2J\u202e\x07\u009b\0\r\n" + fixture + "fn broken("
  const file = "-source.blood"
  writeFileSync(join(cwd, file), input)
  const expected = await highlight(input)
  assert.ok(expected.hasErrors)
  for (const args of [
    ["--format=json"],
    ["--format", "json", "--color=always", "--palette=light", "--", file],
    ["--format=ansi", "--format=json", "-"],
  ]) {
    const output = run(args, { cwd, input, env: { FORCE_COLOR: "1" } })
    assert.equal(output.endsWith("\n"), true)
    assert.doesNotMatch(output.slice(0, -1), /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u)
    const result = JSON.parse(output)
    assert.deepEqual(result, expected)
    validate(result)
    assert.equal(result.tokens.map(({ start, end }) => input.slice(start, end)).join(""), input)
  }
  assert.deepEqual(JSON.parse(run(["--format=json"], { input: "" })), await highlight(""))
  assert.equal(run(["--format=json", "--format=ansi"]), fixture)
  assert.match(run(["--format=json"], { input: Buffer.of(0xff), status: 1 }), /UTF-8/)
})

test("large fragmented JSON documents stay within the documented encoding bound", () => {
  const longest = [...scopes].sort((a, b) => b.length - a.length)[0]
  const tokenBytes =
    Buffer.byteLength(
      JSON.stringify({ start: MAX_SOURCE_LENGTH, end: MAX_SOURCE_LENGTH, scope: longest }),
    ) + 1
  // One nonempty token per UTF-16 unit at most, up to six UTF-8 bytes per
  // source unit (JSON escapes), and the fixed object keys, brackets and LF.
  const maximum = (tokenBytes + 6) * MAX_SOURCE_LENGTH + 64
  assert.ok(maximum < 71 * 1024 * 1024)

  const input = "fn f() { [" + "0,".repeat(120_000) + "] }\n// " + "界".repeat(700_000)
  assert.ok(Buffer.byteLength(input) > 2 * 1024 * 1024)
  assert.ok(input.length < MAX_SOURCE_LENGTH)
  const output = run(["--format=json"], { input, maxBuffer: maximum })
  assert.ok(Buffer.byteLength(output) < maximum)
  const result = JSON.parse(output)
  assert.equal(result.source, input)
  assert.equal(result.hasErrors, false)
  assert.ok(result.tokens.length >= 240_000)
  validate(result)
})

test("file errors do not emit terminal controls or block on named pipes", (t) => {
  const cwd = workspace(t)
  const missing = "missing\n\x1b]0;test\x07\u202e.blood"
  run([missing], { cwd, status: 1 })
  run(["."], { cwd, status: 1 })
  execFileSync("mkfifo", ["src"], { cwd })
  run(["src"], { cwd, status: 1 })
})

test("strict UTF-8 decoding across file chunks and size limits on files and stdin", (t) => {
  const cwd = workspace(t)
  const file = join(cwd, "example.blood")
  const split = "//" + " ".repeat(65533) + "🌕"
  writeFileSync(file, split)
  assert.equal(run([file]), split)
  for (const input of [Buffer.of(0xed, 0xa0, 0x80), Buffer.of(0xc0, 0x80), Buffer.of(0xf0, 0x9f)]) {
    assert.match(run([], { input, status: 1 }), /UTF-8/)
  }
  const large = "a".repeat(MAX_SOURCE_LENGTH + 1)
  assert.match(run([], { input: large, status: 1 }), /exceeds/)
  writeFileSync(file, large)
  assert.match(run([file], { status: 1 }), /exceeds/)
  writeFileSync(file, "界".repeat(MAX_SOURCE_LENGTH + 1))
  assert.match(run([file], { status: 1 }), /exceeds/)
})

test("Unix pseudo-terminal color policy, EPIPE and output failures", () => {
  const script = fileURLToPath(new URL("pty_check.py", import.meta.url))
  execFileSync("python3", [script, process.execPath, cli], { timeout: 60000 })
})
