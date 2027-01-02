# Highlighting specification

This is the contract for the first release. It was written before the runtime. All
indices below count UTF-16 code units, as in JavaScript string slicing. The native
C parser counts bytes. Neither interpretation counts glyphs or display columns.

## Scope and limits

1. Accept a well-formed Unicode string of at most 1,048,576 UTF-16 units. The
   command line decodes strict UTF-8 and preserves the initial BOM. Every tracked
   Blood 0.0.30 source file fits within this input limit. Invalid encoding,
   resource exhaustion and cancellation fail explicitly. Syntax errors are
   ordinary input. Keep recovery captures and expose the tree's error flag.
2. Each highlight query capture has a name from a finite allowlist, a start
   `a`, an exclusive end `b` and a pattern number `p`. Require
   `0 <= a <= b <= source.length`, with both endpoints at scalar boundaries.
   Ignore zero-length captures. A single pattern has one capture name.
   Disjoint, equal and nested captures are valid. Crossing captures are an
   internal error. Nodes of one syntax tree have this nesting property.
3. Partition the source at the distinct endpoints of all nonempty captures,
   including 0 and the source length. For each nonempty interval, use the
   narrowest enclosing capture, breaking exact ties in favor of the greatest
   pattern number. Use a null scope for gaps. Two neighboring tokens can have
   the same scope. Emit no tokens for empty input.
4. A result has the original source, its tokens and `hasErrors`. Token slices
   concatenate to the exact original string, including whitespace, line endings,
   embedded NUL and unrecognized text. Reject malformed result partitions before
   rendering. Raw token offsets stay usable for slicing the original.
5. HTML is a fragment for a code element. Only generated span tags with known
   classes are markup. Escape ampersand, both quotes and angle brackets. Encode
   CR as a decimal character reference to survive HTML newline normalization.
   The HTML parser cannot preserve U+0000 in text, so display U+FFFD for it.
   DOM text must otherwise equal the source. Do not use the fragment in a URL,
   script, style or attribute context.
6. Terminal output always escapes source control characters, except tabs, LF
   and CR immediately followed by LF. Quote C0, DEL, C1, Unicode line and
   paragraph separators and bidirectional controls with visible ASCII.
   Only renderer-generated color sequences may introduce ESC. Removing them
   leaves the same text as uncolored rendering. Keep CRLF pairs contiguous.
   Treat file names and diagnostics as untrusted input too.
7. The CLI JSON format emits one `Highlight` object followed by an LF.
   Parsing it reconstructs the exact source and token partition. No source
   control characters, bidirectional controls or Unicode line separators
   appear unescaped in the JSON encoding.
8. Build the browser and CLI from the same JavaScript modules and Wasm bytes.
   Concurrent cold callers share initialization. Repeated parses cannot inherit
   an interrupted tree. A query interrupted by a cooperative budget must never
   return a successful partial result. Limit source size, parser work and tree
   density separately. Cooperative budgets are best effort. UI clients needing
   a hard deadline should run the synchronous work in a terminable worker.

## Palette contract

The dark and light RGB terminal palettes must match the corresponding
browser foregrounds for every public scope at ordinary contrast. Changing
themes preserves the source, token boundaries and escaped HTML fragment.
Terminals never receive a command to set their background. The ANSI fallback
uses only red, yellow, bright black, reset and the default foreground.
The [terminal model](terminal.mjs) enumerates the allowed transitions for
the finite palette. [Browser tests](../tests/browser.mjs) compare rendered
CSS with actual escape sequences. These checks do not establish how an
individual terminal maps its 16 named colors to pixels.

## Proof obligations

For the capture sweep, sort by start ascending, end descending and pattern
ascending. Maintain a stack of open captures. At each start, emit up to that
start or the nearest open end, whichever comes first. Pop _all_ captures
ending there before another push. The top is the winner throughout each emitted
segment. Finally flush to the source length. Nesting implies a push fits inside
every active capture and outranks its ancestors. At equal boundaries, popping
before pushing implements half-open semantics.

The induction begins at cursor 0, an empty stack and an empty output. An
emission extends the partition by a strictly positive source slice. Each pop
shortens the stack and each push consumes one sorted capture. The final flush
must reach the source length. Intervals are compared by scalar-aligned
endpoints, so a minimum of two endpoints stays aligned.

Run the unbounded arithmetic checks with Python 3 and Z3.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r spec/requirements.txt
.venv/bin/python spec/check.py
node spec/model.mjs
```

`check.py` checks the local induction steps by asking for counterexamples in
linear integer arithmetic. `model.mjs` defines an independent pointwise oracle,
enumerates short inputs and exercises endpoint ties, containment, permutation
and gaps. The test suite compares the production sweep with this oracle.
These checks assume valid capture geometry and a sorted traversal. They do
not prove the JavaScript engine, the parser, the compiler or the behavior of
third-party hosts. Runtime tests cover those interfaces separately.

## Acceptance before release

- Parse all 7,022 tracked `.blood` and `.🩸` files at
  `anomalyco/blood@c28f09053cb2fdabfd3bd6ee6aa8222ad3614309` without
  unexpected error nodes. Run the upstream grammar tests and independent
  regressions for Unicode, line endings, data manifests and recovery.
- Exercise all advertised scopes on golden fixtures. Ensure every represented
  language family has shared lexical checks in Tree-sitter and TextMate.
  Document context exceptions explicitly. A successful parse does not establish
  correct classifications.
- Check the generated C, query projections, Wasm, editor configurations and
  package contents for drift. Verify actual installed npm, CLI, Neovim, Zed
  and VSIX artifacts in fresh directories. Test browser deployment over HTTP
  without a build tool, including hostile source and concurrent initialization.
- Check deterministic malformed and Unicode inputs, property tests, strict
  source limits and recovery after cancellation. Record real performance and
  memory on named samples. Include Linux and macOS checks, distinguish local
  runs from CI configuration and document any GUI gaps.

## Additional executable models

With the dependencies above installed, `npm run spec` also exercises these
independent checks.

| File                      | Property                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `runtime.py`              | Two-client initialization, rejection, parser cancellation, reuse and disposal. Two negative controls demonstrate stale state. |
| `terminal.mjs`            | Exhaustive Unicode scalar classification, CRLF boundary cases and reachability of palette and reset transitions.              |
| [Lexer model](lexical.md) | One-step correspondence between the generated comment lexer and the reference machine, plus string scanner boundary probes.   |
| `queries.mjs`             | Finite closure over sibling roles and order compression of priorities and interval positions.                                 |
| `cursor.mjs`              | Bounded delimiter states. Cursor tests replay concrete witnesses through TextMate and Oniguruma.                              |

The [numeric-word model](numeric.mjs) independently enumerates 10,910
short radix and decimal shapes, including separator, exponent and suffix
boundaries. The cross-engine tests replay all of them through Wasm and
Oniguruma and assert that invalid words never emit numeric captures.
The model deliberately excludes magnitude and type validity.

The sanitizer mode is separate. Run `CC=clang node spec/lexical.mjs --sanitize`
to test the scanner on generated input with AddressSanitizer and
UndefinedBehaviorSanitizer.
