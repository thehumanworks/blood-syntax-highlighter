#!/usr/bin/env node
import { constants } from "node:fs"
import { open } from "node:fs/promises"
import process from "node:process"
import { VERSION } from "./generated.js"
import { highlight, renderAnsi } from "./index.js"
import { diagnosticText, jsonText, type Palette } from "./terminal.js"
import { MAX_SOURCE_LENGTH } from "./types.js"

const help = `Usage: blood-highlight [options] [--] [FILE|-]

Highlight one UTF-8 Blood file or standard input (default).
  --format NAME   ansi (default) or json (also --format=NAME)
  --color WHEN    auto, always or never (also --color=WHEN)
  --no-color      Same as --color=never
  --palette NAME  auto, ansi16, truecolor or light (also --palette=NAME)
  -h, --help      Show this help
  -V, --version   Print the version

Auto uses stdout's terminal and Blood's color environment settings.
Auto palette uses truecolor for COLORTERM=truecolor or 24bit, otherwise ansi16.
Use --palette=light for RGB on light backgrounds.
ANSI output quotes terminal controls, preserving tabs, LF and CRLF.
JSON emits one Highlight object with exact source, UTF-16 tokens and hasErrors.
Color and palette settings apply only to ANSI output.
Input limit: ${MAX_SOURCE_LENGTH} UTF-16 code units.
`

class UsageError extends Error {}

type Color = "auto" | "always" | "never"

function options(args: string[]) {
  let format: "ansi" | "json" = "ansi"
  let color: Color = "auto"
  let palette: Palette | "auto" = "auto"
  let file: string | undefined
  let positional = false
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (positional || arg === "-" || !arg.startsWith("-")) {
      if (file !== undefined) throw new UsageError("Expected just one input file")
      file = arg
    } else if (arg === "--") {
      positional = true
    } else if (arg === "--help" || arg === "-h") {
      return { message: help }
    } else if (arg === "--version" || arg === "-V") {
      return { message: VERSION + "\n" }
    } else if (arg === "--format" || arg.startsWith("--format=")) {
      const value = arg === "--format" ? args[++i] : arg.slice("--format=".length)
      if (value !== "ansi" && value !== "json") {
        throw new UsageError("Expected ansi or json for --format")
      }
      format = value
    } else if (arg === "--no-color") {
      color = "never"
    } else if (arg === "--palette" || arg.startsWith("--palette=")) {
      const value = arg === "--palette" ? args[++i] : arg.slice("--palette=".length)
      if (value !== "auto" && value !== "ansi16" && value !== "truecolor" && value !== "light") {
        throw new UsageError("Expected auto, ansi16, truecolor or light for --palette")
      }
      palette = value
    } else if (arg === "--color" || arg.startsWith("--color=")) {
      const value = arg === "--color" ? args[++i] : arg.slice("--color=".length)
      if (value !== "auto" && value !== "always" && value !== "never") {
        throw new UsageError("Expected auto, always or never for --color")
      }
      color = value
    } else {
      throw new UsageError("Unknown option " + arg)
    }
  }
  if (palette === "auto") {
    const hint = process.env.COLORTERM?.toLowerCase()
    palette = hint === "truecolor" || hint === "24bit" ? "truecolor" : "ansi16"
  }
  return { format, color, palette, file: file ?? "-" }
}

// Match Blood's std.sys.ColorMode on Unix, including its precedence for conflicting hints.
function useColor(mode: Color): boolean {
  if (mode !== "auto") return mode === "always"
  const { NO_COLOR, FORCE_COLOR, CLICOLOR_FORCE, CLICOLOR, TERM } = process.env
  if (NO_COLOR) return false
  if ([FORCE_COLOR, CLICOLOR_FORCE].some((v) => v && v !== "0")) return true
  return CLICOLOR !== "0" && TERM !== "dumb" && !!process.stdout.isTTY
}

const tooLarge = `Input exceeds ${MAX_SOURCE_LENGTH} UTF-16 code units`

async function decode(chunks: AsyncIterable<Uint8Array>): Promise<string> {
  // Preserve BOM as source and reject malformed or truncated sequences, including at EOF.
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
  let source = ""
  for await (const chunk of chunks) {
    source += decoder.decode(chunk, { stream: true })
    if (source.length > MAX_SOURCE_LENGTH) throw new Error(tooLarge)
  }
  return source + decoder.decode()
}

async function read(file: string): Promise<string> {
  if (file === "-") return decode(process.stdin)
  // Node decodes invalid argv bytes to U+FFFD, possibly naming a different file.
  if (file.includes("\uFFFD")) {
    throw new Error("Ambiguous filename containing U+FFFD. Redirect the file to stdin instead")
  }
  // O_NONBLOCK lets us check a named pipe without waiting for a writer.
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY)
  try {
    const stat = await handle.stat()
    if (!stat.isFile()) throw new Error("Expected a regular file. Use stdin for streams")
    if (stat.size > MAX_SOURCE_LENGTH * 3) throw new Error(tooLarge)
    return await decode(handle.createReadStream())
  } finally {
    await handle.close()
  }
}

function fail(message: string, status: number) {
  process.exitCode = status
  process.stderr.write(`blood-highlight: ${diagnosticText(message)}\n`)
}

// Let Node drain asynchronous pipes. A downstream command such as head can stop early.
process.stdout.on("error", (error) => {
  if (error.code !== "EPIPE") fail("Cannot write output", 1)
})
process.stderr.on("error", () => {
  process.exitCode ||= 1
})

try {
  const args = options(process.argv.slice(2))
  if (args.message !== undefined) {
    process.stdout.write(args.message)
  } else {
    const result = await highlight(await read(args.file))
    const output =
      args.format === "json"
        ? jsonText(result) + "\n"
        : renderAnsi(result, { color: useColor(args.color), palette: args.palette })
    process.stdout.write(output)
  }
} catch (error) {
  if (error instanceof UsageError) fail(error.message + ". Try --help", 2)
  else if (
    error instanceof TypeError &&
    "code" in error &&
    error.code === "ERR_ENCODING_INVALID_ENCODED_DATA"
  ) {
    fail("Input must be valid UTF-8", 1)
  } else fail(error instanceof Error ? error.message : "Unable to highlight input", 1)
}
