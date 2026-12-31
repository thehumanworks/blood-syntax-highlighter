import { highlight, renderHtml } from "@thehumanworks/blood-syntax-highlighter"

const result = await highlight('fn greet(name: str) -> str { "Hello, $name!" }')
console.log(renderHtml(result))
