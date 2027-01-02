// Real compiler witness. Use a caller-supplied versioned Blood
// executable; never install a compiler or modify the caller's checkout/store.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import pins from "./blood-baselines.json" with { type: "json" }

const args = process.argv.slice(2)
const version =
  args.find((arg) => arg.startsWith("--blood-version="))?.slice("--blood-version=".length) ??
  pins.primary
const binaryArg = args.find((arg) => !arg.startsWith("--"))
assert.ok(
  binaryArg && Object.hasOwn(pins.releases, version),
  `Supply a compiler path; --blood-version defaults to ${pins.primary}`,
)
const binary = resolve(binaryArg)
const versionCheck = spawnSync(binary, ["--version"], { encoding: "utf8", timeout: 30_000 })
assert.ifError(versionCheck.error)
assert.equal(versionCheck.status, 0, versionCheck.stderr)
assert.equal(versionCheck.stdout.split(/\s+/)[1], version)

const decimal = "expected decimal integer with optional integer suffix"
const hash = "`#` starts no Blood token"
const bad = [
  [
    "0b102",
    version === "0.0.30" ? "expected binary integer with optional integer suffix" : decimal,
  ],
  ["0x1foo", version === "0.0.30" ? "expected hex integer with optional integer suffix" : decimal],
  ["1f16", decimal],
  ["1e-", "expected exponent digits"],
  ["1.2u64", "expected `f32` or `f64` after a floating literal"],
  ["0o7_u8", "expected octal digit after `_`"],
  ["r#123", version === "0.0.30" ? "raw identifier cannot start with a digit" : hash],
  ["r##1", hash],
  ["r#r#1", hash],
  [
    "-0b102",
    version === "0.0.30" ? "expected binary integer with optional integer suffix" : decimal,
  ],
]
const root = mkdtempSync(join(tmpdir(), "blood-numeric-witness-"))
const good = ["0xffu64", "0b10u64", "0o77u64", "1__2u64", "1.2__f64", "1e-3f64", "r#a0"]
try {
  for (const [i, [word, diagnostic]] of [
    ...bad,
    ...good.map((word) => [word, undefined]),
  ].entries()) {
    const cwd = join(root, "packages", String(i))
    const scratch = join(root, "scratch", String(i))
    mkdirSync(cwd, { recursive: true })
    mkdirSync(scratch, { recursive: true })
    writeFileSync(join(cwd, "package.blood"), 'Package { name: "probe" }\n')
    const body =
      word === "r#a0"
        ? "pub fn f() -> u64 { let r#a0 = 42u64\n r#a0 }"
        : `pub fn f() -> bool { let value = ${word}\n true }`
    writeFileSync(join(cwd, "probe.blood"), "namespace probe\n" + body + "\n")
    const result = spawnSync(
      binary,
      ["--db", join(scratch, "db"), "--json", "check", "--offline"],
      {
        cwd,
        env: {
          ...process.env,
          HOME: join(scratch, "home"),
          XDG_CACHE_HOME: join(scratch, "cache"),
          BLOOD_PKG_CACHE: join(scratch, "pkgs"),
          BLOOD_TOOLCHAIN: "local",
          BLOOD_OFFLINE: "1",
        },
        encoding: "utf8",
        timeout: 60_000,
      },
    )
    assert.ifError(result.error)
    const report = JSON.parse(result.stdout)
    if (diagnostic) {
      assert.equal(result.status, 1, word)
      assert.equal(report.ok, false, word)
      assert.ok(
        report.diagnostics.some(
          (item) => item.includes("syntax_error") && item.includes(diagnostic),
        ),
        `${word}: ${JSON.stringify(report.diagnostics)}`,
      )
    } else {
      assert.equal(result.status, 0, word)
      assert.equal(report.ok, true, word)
    }
  }
  console.log(`Blood ${version}: ${bad.length} syntax refusals and ${good.length} accepted probes`)
} finally {
  rmSync(root, { recursive: true, force: true })
}
