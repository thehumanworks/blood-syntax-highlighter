const source = document.querySelector("#source")
const preview = document.querySelector("#output")
const status = document.querySelector("#status")
const copy = document.querySelector("#copy")
const theme = document.querySelector("#theme")

theme.addEventListener("click", () => {
  const isDark = document.body.dataset.theme === "dark"
  document.body.dataset.theme = isDark ? "light" : "dark"
  theme.querySelector("span").textContent = isDark ? "Dark" : "Light"
  theme.setAttribute("aria-label", isDark ? "Switch to dark theme" : "Switch to light theme")
})

let worker
let revision = 0
let pending = null
let deadline
let debounce
let html

function update() {
  if (pending !== null) return
  clearTimeout(debounce)
  const id = revision
  pending = id

  function failure(message) {
    if (pending !== id) return
    clearTimeout(deadline)
    pending = null
    worker?.terminate()
    worker = null
    // Edits can arrive after dispatch. A failed stale request must never
    // consume the newer revision waiting behind it.
    if (id !== revision) return update()
    preview.textContent = source.value
    copy.disabled = true
    status.textContent = message
  }

  const unavailable = "Worker unavailable. Serve this directory over HTTP."
  try {
    worker ??= new Worker(new URL("./worker.js", import.meta.url), { type: "module" })
    worker.onerror = () => failure(unavailable)
    worker.onmessage = ({ data }) => {
      if (pending !== id || data.id !== id) return
      if (data.error) return failure(data.error)
      clearTimeout(deadline)
      pending = null
      if (id !== revision) return update()
      html = data.html
      // Only the escaped fragment produced by renderHtml goes into this sink.
      preview.innerHTML = html
      copy.disabled = false
      status.textContent =
        `${data.count} highlighted tokens` + (data.hasErrors ? " · Syntax recovery active" : "")
    }
    worker.postMessage({ id, source: source.value })
    deadline = setTimeout(() => failure("Highlighting timed out. Try a shorter example."), 12000)
  } catch {
    failure(unavailable)
  }
}

function changed() {
  revision++
  clearTimeout(debounce)
  copy.disabled = true
  status.textContent = "Highlighting…"
  debounce = setTimeout(update, 120)
}

source.addEventListener("input", changed)
document.querySelector("#reset").addEventListener("click", () => {
  source.value = source.defaultValue
  source.setSelectionRange(0, 0)
  source.focus()
  source.scrollTo(0, 0)
  preview.parentElement.scrollTo(0, 0)
  changed()
})
copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(html)
    status.textContent = "Copied HTML"
  } catch {
    status.textContent = "Clipboard unavailable. Use HTTPS or localhost and allow clipboard access."
  }
})
update()
