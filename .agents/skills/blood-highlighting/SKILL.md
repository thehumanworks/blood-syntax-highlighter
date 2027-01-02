---
name: blood-highlighting
description: Preview or extract syntax-only source ranges from Blood (.blood or .🩸) files using the Blood syntax highlighter. Use when styling a code block, building editor or shell integration, or examining lexical highlighting. Do not substitute it for compiler diagnostics or the Blood language server.
---

# Blood syntax highlighting

Prefer an existing `blood-highlight` command. From the repository checkout,
use `node dist/js/cli.js` after `npm ci --ignore-scripts && npm run build`.
With the repository available as a Nix flake, use `nix run . -- ...`. Do not
install globally or change an editor profile just to extract syntax ranges.

## Choose an output

- Terminal preview: `blood-highlight --color=always --palette=truecolor -- path.blood`.
  Select `--palette=light` for a light background. Without forced color, a pipe
  emits control-safe plain text.
- Machine ranges: `blood-highlight --format=json -- path.blood > ranges.json`.
  For stdin, pass `-`. Output is one JSON object and LF; color flags have no
  effect. `source` is exact UTF-8-decoded text, `tokens` is a contiguous map
  of UTF-16 start/exclusive-end offsets with lexical `scope` or `null`, and
  `hasErrors` reports parser recovery, not compiler errors.
- Browser rendering: use `highlight`, `renderHtml` and the packaged stylesheet
  as described in [the web guide](../../../docs/web.md). The HTML fragment is
  intended only for a code element's text context.

## Work with ranges safely

Read the JSON as data. Do not run source text as shell or JavaScript code.
Do not directly print decoded source from an untrusted file to a terminal;
use the control-safe renderer. Offsets are not byte offsets or Unicode
code-point counts. For example, in JavaScript, summarize a result without
printing source:

```sh
node --input-type=module -e '
  import { readFileSync } from "node:fs";
  const { source, tokens, hasErrors } = JSON.parse(readFileSync(process.argv[1], "utf8"));
  const counts = new Map();
  let cursor = 0;
  for (const { start, end, scope } of tokens) {
    if (start !== cursor || end <= start || end > source.length ||
        !source.slice(start, end).isWellFormed()) throw new Error("Invalid range");
    if (scope !== null && (typeof scope !== "string" || !/^[a-z]+(?:\.[a-z]+)*$/.test(scope)))
      throw new Error("Invalid scope");
    cursor = end;
    counts.set(scope ?? "unstyled", (counts.get(scope ?? "unstyled") ?? 0) + 1);
  }
  if (cursor !== source.length || typeof hasErrors !== "boolean")
    throw new Error("Invalid highlight result");
  console.log(JSON.stringify({ hasErrors, counts: Object.fromEntries(counts) }));
' ranges.json
```

A nonzero CLI exit means no valid result was produced. Keep the original file
unchanged. Input is limited to 1,048,576 UTF-16 units, with a cooperative parse
budget and tree-density limit. Stream or allow up to 71 MiB for the JSON output.
The required grammar compatibility baseline is Blood 0.0.28; syntax-only
highlighting cannot establish type, ownership or semantic correctness. For
changes to Blood source, use the matching `blood check` compiler.

## Change the highlighter itself

Follow [CONTRIBUTING.md](../../../CONTRIBUTING.md). Keep parser generation, the
Wasm hash lock and Zed pin synchronized. Add a focused failing fixture first;
verify Tree-sitter and the independent TextMate/Oniguruma grammar. Do not
regenerate the palette or edit generated files manually.
