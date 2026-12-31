# Browser and JavaScript guide

## Serve the standalone package

Extract `artifacts/blood-web.tar.gz` into an empty web directory and serve it
over HTTP. To build just the browser and Node files from a checkout, run
`npm ci --ignore-scripts` and `npm run build`. The same files appear under
`dist/`.

```sh
mkdir blood-demo
tar -xzf artifacts/blood-web.tar.gz -C blood-demo
python3 -m http.server 8000 --bind 127.0.0.1 --directory blood-demo
```

Open [localhost](http://127.0.0.1:8000/). The example uses a module worker.
It keeps at most one active request, discards stale responses and terminates
a worker that exceeds its deadline. Clipboard access needs a secure context
such as localhost or HTTPS and may require a browser permission.

## Embed a code block

Copy the entire `js/` directory from the web archive into your site. Keep the
two Wasm files alongside the JavaScript modules. For an npm installation,
copy `node_modules/@thehumanworks/blood-syntax-highlighter/dist/js/` instead.
Add the following to your page.

```html
<link rel="stylesheet" href="./js/theme.css" />
<pre class="blood" data-theme="dark"><code id="example"></code></pre>
<script type="module" src="./example.js"></script>
```

Create `example.js` next to the page.

```js
import { highlight, renderHtml } from "./js/index.js"

const source = 'pub fn label(n: i64) -> str { "item $n" }'
const element = document.querySelector("#example")
element.textContent = source
const result = await highlight(source)
element.innerHTML = renderHtml(result)
```

Use native ES modules and WebAssembly. Serve JavaScript as `text/javascript`
and Wasm as `application/wasm`. For a site with a content security policy,
the demo runs with this policy when all assets are on the same origin.

```text
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'
```

The demo has no third-party network requests. The runtime loads its Wasm from
its own directory. With a bundler, keep the distribution as static files to
preserve those relative URLs and avoid processing the Node-only dynamic
imports in the Wasm loader. Opening the demo directly with `file://` is
unsupported. Never serve untrusted replacement modules.

## Choose the colors

The standalone demo starts in **Blood Dark**. Use the button beside the title to
switch between dark and light without changing your source or the copied HTML.
**Copy HTML** returns just the escaped token spans. Keep the stylesheet and a
`.blood` wrapper on the destination page.

For embeds, set `data-theme="dark"` or `data-theme="light"` on the element
with `class="blood"`. Omitting the attribute follows the operating system.
The [Blood Dark palette](architecture.md#blood-dark) uses the site's code
colors. The light variant keeps the same red and darkens the warm neutrals.
A preference for increased contrast adjusts the keyword and punctuation
colors on both backgrounds. The stylesheet uses installed fonts only.

Load custom rules after the packaged stylesheet. For example, to bring the
grey punctuation and comments forward while retaining the site's red, use
the following on a dark block.

```css
.blood[data-theme="dark"] {
  --blood-punctuation: #a8a195;
}
```

Other variables include `--blood-keyword`, `--blood-variable`, `--blood-type`,
`--blood-function`, `--blood-literal`, `--blood-background` and `--blood-font`.
Set `--blood-comment` or `--blood-string` to override just comments or
string and character text. To single out a value as in Blood's annotated
examples, wrap its span in `<mark>` after rendering. The highlighter never
inserts these annotations automatically.

## Reuse a parser

```js
import { createHighlighter, renderHtml } from "./js/index.js"

const highlighter = await createHighlighter()
try {
  for (const element of document.querySelectorAll("pre.blood code")) {
    const result = highlighter.highlight(element.textContent)
    element.innerHTML = renderHtml(result)
  }
} finally {
  highlighter.dispose()
}
```

In Node, import the same functions from `@thehumanworks/blood-syntax-highlighter`.
The package exposes ESM and TypeScript declarations. Install it from the npm
tarball described in the [README](../README.md).

| API                                       | Contract                                                                    |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `highlight(source, options?)`             | Returns a promise for one `Highlight` and disposes its parser.              |
| `createHighlighter()`                     | Returns a promise for a reusable highlighter with its own parser.           |
| `highlighter.highlight(source, options?)` | Synchronously parses one document.                                          |
| `highlighter.dispose()`                   | Releases the parser. Calling twice is safe.                                 |
| `renderHtml(result)`                      | Returns an escaped HTML fragment for a code element.                        |
| `renderAnsi(result, { color, palette })`  | Returns [terminal text](terminal.md#choose-a-palette). Defaults to ANSI 16. |
| `scopes`                                  | Lists all 27 public scope names.                                            |
| `MAX_SOURCE_LENGTH`                       | Maximum accepted JavaScript string length.                                  |

The first caller starts the runtime. Concurrent calls share its promise,
compiled language and query. A loading failure clears the promise so the
caller can retry. Reusable parsers are independent. Calls parse complete
documents and return no live Tree-sitter objects.

## Source ranges and rendering

A `Highlight` contains the exact `source`, an array of `tokens` and a
`hasErrors` flag for parser recovery. Every token has `start`, `end` and
`scope`. Slice with `source.slice(start, end)`. Offsets count UTF-16 code
units. Tokens never split a surrogate pair. Null scopes retain gaps such as
whitespace. Joining all slices reconstructs the source, including CRLF,
comments and embedded NUL.

Use `renderHtml` only in an HTML text context inside a code element. It
escapes source text, encodes carriage returns and displays U+0000 as U+FFFD.
The token API preserves the original U+0000. If your application uses
Trusted Types, create DOM spans with `textContent` from the token ranges.
The CSS class for `function.call`, for example, is `blood-function-call`.

## Failure modes

The JavaScript API requires a well-formed Unicode string. It rejects unpaired
surrogates and invalid timeout values. A syntax error still returns a result
with recovery information. A `HighlightLimitError` has a `reason` of
`size` (over 1,048,576 UTF-16 units), `density` (over 524,288 tree nodes),
`query` (the query engine exceeded its simultaneous match budget) or
`timeout`. The parse and query deadline defaults to 10,000 milliseconds.
Use `{ timeoutMs: 500 }` for a shorter budget. The deadline excludes Wasm
startup, token assembly and rendering. The engine checks it cooperatively,
so one long operation can exceed it. Handle failure by showing the source
as plain text. Use a terminable worker for untrusted interactive documents,
as in [the example](../examples/demo.js).
