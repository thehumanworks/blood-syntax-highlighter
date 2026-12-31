// Install a real tarball in an unrelated prefix. Invoke the executable by name.
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../", import.meta.url))
const cwd = mkdtempSync(join(tmpdir(), "blood shell #"))
try {
  let tarball = process.argv[2] && resolve(process.argv[2])
  if (!tarball) {
    const result = execFileSync(
      "npm",
      ["pack", "--ignore-scripts", "--json", "--pack-destination", cwd],
      { cwd: root },
    )
    tarball = join(cwd, JSON.parse(result)[0].filename)
  }
  execFileSync(
    "npm",
    [
      "install",
      "--global",
      "--prefix",
      cwd,
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--offline",
      tarball,
    ],
    { cwd },
  )
  const env = { ...process.env, PATH: join(cwd, "bin") + ":" + process.env.PATH }
  const file = "-example file.blood"
  const source = "pub fn f() -> i64 { 42 }\n"
  writeFileSync(join(cwd, file), source)
  const script = `set -eu
    blood-highlight --color=always --palette=truecolor -- "$1"
    blood-highlight --color=always --palette=light -- "$1"
    printf '%s' "$2" | blood-highlight --no-color --palette=truecolor -`
  for (const [shell, args] of [
    ["sh", []],
    ["bash", ["--noprofile", "--norc"]],
    ["zsh", ["-f"]],
  ]) {
    const result = spawnSync(shell, [...args, "-c", script, shell, file, source], {
      cwd,
      env,
      encoding: "utf8",
      timeout: 30000,
    })
    if (shell !== "sh" && result.error?.code === "ENOENT") {
      console.log("Skipped unavailable shell", shell)
      continue
    }
    assert.ifError(result.error)
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stderr, "")
    assert.match(result.stdout, /^\x1b\[38;2;220;31;58mpub\x1b\[0m/)
    assert.match(result.stdout, /\x1b\[38;2;10;10;10mf\x1b\[0m/)
    assert.ok(result.stdout.endsWith(source))
    assert.equal(result.stdout.replace(/\x1b\[[\d;]+m/g, ""), source.repeat(3))
    console.log("Installed CLI passed in", shell)
  }
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
