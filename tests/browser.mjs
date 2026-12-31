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
  const page = await browser.newPage({ viewport: { width: 1236, height: 850 } })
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
  assert.notEqual(
    await page
      .locator(".blood-keyword")
      .first()
      .evaluate((el) => getComputedStyle(el).color),
    await output.evaluate((el) => getComputedStyle(el).color),
  )
  assert.ok(requested.has("web-tree-sitter.wasm") && requested.has("tree-sitter-blood.wasm"))
  if (process.env.BROWSER_SNAPSHOT) await page.screenshot({ path: process.env.BROWSER_SNAPSHOT })
  const attack = '// 🩸 </span><img src=x onerror="throw 1"> &amp;\nfn f() { "<script>" }'
  await input.fill(attack)
  await page.waitForFunction(
    (text) => document.querySelector("#output").textContent === text,
    attack,
  )
  assert.equal(await output.locator(":not(span)").count(), 0)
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
