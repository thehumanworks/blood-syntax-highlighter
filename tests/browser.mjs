import assert from "node:assert/strict"
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { extname, resolve, sep } from "node:path"
import { once } from "node:events"
import { chromium, firefox, webkit } from "playwright"

const browsers = { chromium, firefox, webkit }
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
}

export async function verifyBrowsers(dir) {
  const prefix = "/highlighting demo #1/"
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname)
    const file = resolve(dir, path.slice(prefix.length))
    if (!path.startsWith(prefix) || !file.startsWith(dir + sep)) {
      response.writeHead(404).end()
      return
    }
    try {
      const data = await readFile(file)
      response.writeHead(200, {
        "Content-Type": types[extname(file)] ?? "application/octet-stream",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'",
        "X-Content-Type-Options": "nosniff",
      })
      response.end(data)
    } catch {
      response.writeHead(404).end()
    }
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const base = `http://127.0.0.1:${server.address().port}`
  const url = base + prefix.split("/").map(encodeURIComponent).join("/") + "index.html"
  try {
    for (const name of (process.env.BROWSERS || "chromium").split(",")) {
      const config =
        name === "chromium" && process.env.CHROMIUM_PATH
          ? { executablePath: process.env.CHROMIUM_PATH }
          : {}
      const browser = await browsers[name].launch(config)
      try {
        await check(browser, url)
        await checkWorkerRecovery(browser, url)
        console.log(`Passed ${name} ${browser.version()} on the standalone web archive`)
      } finally {
        await browser.close()
      }
    }
  } finally {
    server.close()
  }
}

async function check(browser, url) {
  const page = await browser.newPage({
    colorScheme: "light",
    viewport: { width: 1236, height: 850 },
  })
  const failures = []
  const requested = new Set()
  page.on("pageerror", (error) => failures.push(error.message))
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== new URL(url).origin) failures.push(request.url())
    requested.add(new URL(request.url()).pathname.split("/").at(-1))
  })
  await page.goto(url)
  await page.waitForFunction(
    () =>
      !document.querySelector("#copy").disabled ||
      document.querySelector("#status").textContent.includes("unavailable"),
  )
  const input = page.locator("#source")
  const output = page.locator("#output")
  const source = await input.inputValue()
  assert.equal(await output.textContent(), source)
  assert.equal(await page.locator(".blood-function").first().textContent(), "label")
  assert.equal(
    await page.locator(".blood-module").evaluate((el) => getComputedStyle(el).color),
    "rgb(227, 225, 221)",
  )
  assert.ok(requested.has("web-tree-sitter.wasm") && requested.has("tree-sitter-blood.wasm"))
  if (process.env.BROWSER_SNAPSHOT) await page.screenshot({ path: process.env.BROWSER_SNAPSHOT })
  await checkColors(page, input, output)
  await comparePalettes(page)
  const attack = '// 🩸 </span><img src=x onerror="throw 1"> &amp;\nfn f() { "<script>" }'
  await input.fill(attack)
  await page.waitForFunction(
    (text) => document.querySelector("#output").textContent === text,
    attack,
  )
  assert.equal(await output.locator(":not(span)").count(), 0)
  const malformed = "fn f() { 0b102 }\nfn next() { 42 }"
  await input.fill(malformed)
  await page.waitForFunction(
    (text) =>
      document.querySelector("#output").textContent === text &&
      document.querySelector("#status").textContent.includes("recovery"),
    malformed,
  )
  assert.deepEqual(await output.locator(".blood-number").allTextContents(), ["42"])
  const repaired = malformed.replace("0b102", "0b10")
  await input.fill(repaired)
  await page.waitForFunction(
    (text) =>
      document.querySelector("#output").textContent === text &&
      !document.querySelector("#status").textContent.includes("recovery"),
    repaired,
  )
  assert.deepEqual(await output.locator(".blood-number").allTextContents(), ["0b10", "42"])
  await input.fill("fn interrupted(")
  await page.waitForFunction(() =>
    document.querySelector("#status").textContent.includes("recovery"),
  )
  await page.locator("#reset").click()
  await page.waitForFunction(
    (text) => document.querySelector("#output").textContent === text,
    source,
  )
  await page.setViewportSize({ width: 365, height: 820 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))

  const pane = page.locator("pre")
  const clipped = await pane.evaluate(
    (el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight,
  )
  assert.equal(clipped, false, "Mobile preview must fit the sample")
  const long = "// " + "x".repeat(150) + "\n" + "fn read() {}\n".repeat(50)
  await input.fill(long)
  await page.waitForFunction((text) => document.querySelector("#output").textContent === text, long)
  for (const panel of [input, pane]) {
    assert.ok(
      await panel.evaluate((el) => {
        el.scrollTo(50, 200)
        return el.scrollTop
      }),
    )
  }
  await page.locator("#reset").click()
  await page.waitForFunction(
    (text) => document.querySelector("#output").textContent === text,
    source,
  )
  for (const panel of [input, pane]) {
    assert.deepEqual(await panel.evaluate((el) => [el.scrollTop, el.scrollLeft]), [0, 0])
  }

  // Exercise non-worker ESM loading too, including concurrent startup and DOM parsing.
  const specimens = ["", "α<β\r\n\u0000", "fn f() {}\r// 🍞", "\ufeff/// </code><script>", attack]
  const roundtrip = await page.evaluate(async (sources) => {
    const api = await import("./js/index.js")
    return Promise.all(
      sources.map(async (text) => {
        const result = await api.highlight(text)
        const element = document.createElement("code")
        element.innerHTML = api.renderHtml(result)
        for (const child of element.children) {
          if (child.tagName !== "SPAN" || !/^blood-[a-z-]+$/.test(child.className))
            throw new Error("Unexpected markup")
        }
        return element.textContent
      }),
    )
  }, specimens)
  assert.deepEqual(
    roundtrip,
    specimens.map((s) => s.replaceAll("\0", "\ufffd")),
  )
  assert.deepEqual(failures, [])
}

// Observe final computed styles in the installed demo, including the cascade
// and OS preference. These values are independent of the palette generator.
async function checkColors(page, input, output) {
  const source = `/// Exercise both arms.
fn apply(mut v: Vault, action: Action) {
    match action {
        .Deposit(n) => v.balance += n.to_u64()
        .Lock => v.locked = true
    }
}

test "initial" {
    let v = Vault { balance: 0, locked: false }
}`
  await input.fill(source)
  await page.waitForFunction(
    (text) => document.querySelector("#output").textContent === text,
    source,
  )
  const styles = await output.locator("span").evaluateAll((tokens) =>
    Object.fromEntries(
      tokens.map((el) => {
        const { color, fontStyle } = getComputedStyle(el)
        return [el.textContent, [color, fontStyle]]
      }),
    ),
  )
  for (const [rgb, tokens] of [
    ["220, 31, 58", ["fn", "mut", "match", "true", "test", "let", "false"]],
    ["227, 225, 221", ["action", "n", "balance", "locked"]],
    ["168, 161, 149", ["Vault", "Action", "Deposit", "Lock"]],
    ["255, 255, 255", ["apply", "to_u64"]],
    ["209, 188, 140", ["initial", "0"]],
    ["104, 104, 104", [".", "=>", "(", "}", "+=", "/// Exercise both arms."]],
  ]) {
    for (const token of tokens) {
      assert.deepEqual(
        styles[token],
        [`rgb(${rgb})`, token.startsWith("/") ? "italic" : "normal"],
        token,
      )
    }
  }
  const paper = () => page.locator("pre").evaluate((el) => getComputedStyle(el).backgroundColor)
  assert.equal(await paper(), "rgb(10, 10, 10)")
  assert.equal(await output.locator("mark").count(), 0)
  const markup = await output.innerHTML()
  await page.emulateMedia({ colorScheme: "dark" })
  await page.getByRole("button", { name: "Switch to light theme" }).click()
  assert.equal(await paper(), "rgb(255, 255, 255)")
  assert.equal(
    await output
      .locator(".blood-keyword")
      .first()
      .evaluate((el) => getComputedStyle(el).color),
    "rgb(220, 31, 58)",
  )
  await page.getByRole("button", { name: "Switch to dark theme" }).click()
  assert.equal(await output.innerHTML(), markup)
  assert.equal(await paper(), "rgb(10, 10, 10)")

  await page.emulateMedia({ contrast: "more" })
  const contrast = () =>
    output.evaluate((root) =>
      ["keyword", "operator", "comment-documentation"].map(
        (name) => getComputedStyle(root.querySelector(".blood-" + name)).color,
      ),
    )
  assert.deepEqual(await contrast(), [
    "rgb(255, 66, 88)",
    "rgb(168, 161, 149)",
    "rgb(168, 161, 149)",
  ])
  await page.locator("#theme").click()
  assert.deepEqual(await contrast(), ["rgb(172, 20, 41)", "rgb(70, 67, 62)", "rgb(70, 67, 62)"])
  await page.locator("#theme").click()
  await page.emulateMedia({ contrast: "no-preference" })

  // An embedded block can follow the OS even inside a dark page. An
  // explicit mark is an author's annotation, not an automatic boolean style.
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme })
    const actual = await page.evaluate(() => {
      const code = document.createElement("code")
      code.className = "blood"
      const mark = document.createElement("mark")
      const token = document.createElement("span")
      token.className = "blood-boolean"
      token.textContent = "false"
      mark.append(token)
      code.append(mark)
      document.body.append(code)
      const result = [
        getComputedStyle(code).backgroundColor,
        getComputedStyle(mark).backgroundColor,
        getComputedStyle(token).color,
      ]
      code.remove()
      return result
    })
    assert.deepEqual(actual, [
      colorScheme === "dark" ? "rgb(10, 10, 10)" : "rgb(255, 255, 255)",
      "rgb(220, 31, 58)",
      "rgb(9, 9, 9)",
    ])
  }
}

// Check the packaged HTML renderer against the terminal output using a
// single-character token for each role, including rarely seen lexical forms.
async function comparePalettes(page) {
  const differences = await page.evaluate(async () => {
    const { renderAnsi, renderHtml, scopes } = await import("./js/index.js")
    const code = document.createElement("code")
    code.className = "blood"
    document.body.append(code)
    const differences = []
    for (const [mode, palette] of [
      ["dark", "truecolor"],
      ["light", "light"],
    ]) {
      code.dataset.theme = mode
      for (const scope of scopes) {
        const sample = { source: "x", tokens: [{ start: 0, end: 1, scope }], hasErrors: false }
        code.innerHTML = renderHtml(sample)
        const actual = getComputedStyle(code.firstElementChild).color
        const sequence = renderAnsi(sample, { palette })
        const rgb = /^\x1b\[38;2;(\d+);(\d+);(\d+)mx\x1b\[0m$/.exec(sequence)
        if (!rgb || actual !== `rgb(${rgb.slice(1).join(", ")})`) {
          differences.push({ mode, scope, actual, sequence })
        }
      }
    }
    code.remove()
    return differences
  })
  assert.deepEqual(differences, [])
}

// Drive the very first worker past its deadline without sleeping for 12 s.
// A newer revision must survive even if its own debounced update was skipped.
async function checkWorkerRecovery(browser, url) {
  const page = await browser.newPage()
  const failures = []
  page.on("pageerror", (error) => failures.push(error.message))
  await page.addInitScript(() => {
    const WorkerClass = window.Worker
    const later = window.setTimeout
    window.Worker = class {
      constructor() {
        window.Worker = WorkerClass
      }
      postMessage() {}
      terminate() {}
    }
    window.setTimeout = function (callback, delay, ...args) {
      if (delay === 12000 && !window.expire) {
        window.expire = callback
        return
      }
      if (delay === 120) {
        callback()
        return
      }
      return later(callback, delay, ...args)
    }
  })
  await page.goto(url)
  await page.locator("#source").fill("fn recent() {}")
  await page.evaluate(() => window.expire())
  await page.waitForFunction(() => !document.querySelector("#copy").disabled)
  assert.equal(await page.locator("#output .blood-function").textContent(), "recent")
  await page.close()
  const disabled = await browser.newPage()
  disabled.on("pageerror", (error) => failures.push(error.message))
  await disabled.addInitScript(() => {
    Object.defineProperty(window, "Worker", {
      value: class {
        constructor() {
          throw new Error("Worker unavailable")
        }
      },
      writable: false,
    })
  })
  await disabled.goto(url)
  assert.match(await disabled.locator("#status").textContent(), /unavailable/)
  assert.equal(
    await disabled.locator("#output").textContent(),
    await disabled.locator("#source").inputValue(),
  )
  assert.deepEqual(failures, [])
  await disabled.close()
}
