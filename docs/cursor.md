# Blood for Cursor and VS Code

## Install

Use `artifacts/blood-syntax-highlighter-0.1.1.vsix`. In Cursor or VS Code,
run **Extensions: Install from VSIX…** in the Command Palette and choose the file.
Cursor also supports [dragging the file into the Extensions pane](https://forum.cursor.com/t/extension-marketplace-changes-transition-to-openvsx/109138).
With the editor's shell command installed, use either of these commands.

```sh
cursor --install-extension artifacts/blood-syntax-highlighter-0.1.1.vsix
code --install-extension artifacts/blood-syntax-highlighter-0.1.1.vsix
```

Disable any other extension that provides `source.blood`, then reload the
window. Open a `.blood` file, a `.🩸` file (U+1FA78), or select **Blood**
in the language picker. This includes `package.blood` and `workspace.blood`.
The extension ID is `thehumanworks.blood-syntax-highlighter`.

## Select Blood Dark

In the editor window, open the Command Palette with **Ctrl+Shift+P** on Linux
or **Cmd+Shift+P** on macOS. Run **Preferences: Color Theme** and choose
**Blood Dark**. In Cursor, use the [Editor Window](https://forum.cursor.com/t/cursor3-how-to-change-colors-other-themes/157659)
for VS Code themes. To switch back, choose your previous theme in the same picker.
You can also set `"workbench.colorTheme": "Blood Dark"` in workspace settings.

Installing this VSIX leaves your current theme selected. Selecting Blood Dark
changes the [color theme](https://code.visualstudio.com/api/references/contribution-points#contributes.themes)
for the whole window, including the editor background and default foreground.
The syntax rules use `source.blood` and the semantic selectors end in `:blood`.
Other languages can lose colors from your previous theme. To keep them, leave
that theme selected and copy the `tokenColors` array from
[Blood Dark](../editors/cursor/blood-dark-color-theme.json) into the
`textMateRules` list under [`editor.tokenColorCustomizations`](https://code.visualstudio.com/docs/configure/themes). If you use a
semantic provider, copy `semanticTokenColors` into `rules` under
`editor.semanticTokenColorCustomizations` too.

The Blood palette uses red keywords and booleans, white calls and attributes,
muted warm types and variants, gold literals, off-white identifiers and grey
punctuation. Comments are italic grey. The interpolation delimiters in
`"Hello, ${name}!"` use the literal color while `name` uses the identifier
color.

The editor applies [bracket pair colors](https://code.visualstudio.com/api/references/theme-color#editor-colors)
after TextMate highlighting. Blood Dark sets all six nesting levels to grey
and flags unexpected brackets in bright red. Like the editor background,
bracket colors affect all languages while the theme is active. If you still
see rainbow brackets, check your workspace color overrides and other
extensions. You can disable bracket pair colorization for Blood alone with
the following language setting.

```json
{
  "[blood]": {
    "editor.bracketPairColorization.enabled": false
  }
}
```

The TextMate grammar assigns the same scope to names in `const` and `let`
bindings. A language server can distinguish the two using
[semantic tokens](https://code.visualstudio.com/api/language-extensions/semantic-highlight-guide),
which Blood Dark renders in the type color for readonly names. Namespaces
keep the same off-white as bindings. Semantic overlays can also
change interpolation colors if the server identifies their delimiters as
operators.

## Build and verify the package

To build the VSIX yourself on Linux or macOS, use Node 22.18 or 24,
npm and `unzip`. Run these commands from the repository root.

```sh
npm ci
node scripts/cursor.mjs package
node scripts/cursor.mjs smoke
```

The package command creates `dist/cursor/` and the VSIX in `artifacts/`.
The smoke test extracts the archive in a temporary directory, checks its
file list and both registrations, compares the packaged files
to their sources, and verifies token colors with the extracted theme and
grammar. To verify an actual installation, supply a local desktop editor CLI.
The test uses fresh user data and extensions directories and removes them
when finished.

```sh
node scripts/cursor.mjs install-smoke cursor
node scripts/cursor.mjs install-smoke code
```

When a declaration word is a local name, the grammar recognizes contexts such
as `for layer in items`, `assert service is .Ready`, `if (layer is .Some)`
and `let ok = layer is .Some`. At a declaration, `service is {}` and
`layer in: Service {}` must retain their type names. The tokenizer uses
same-line cues such as a preceding operator, opening delimiter or condition
head. Across line breaks, after comments or in an unfamiliar expression
position, it can choose the declaration interpretation. Use `r#layer` to
spell an unambiguous identifier where Blood permits it.

## Check highlighting

Try the following in `greet.blood`.

```blood
/// Say hello.
fn greet(name: str) -> str {
    "Hello, ${name}!"
}
```

Place the cursor on `greet` and run **Developer: Inspect Editor Tokens and Scopes**.
Look for `source.blood` and `entity.name.function.blood`. The quoted text is
`string.quoted.double.blood`. Inside the braces, `name` is a variable in a
`meta.embedded.block.blood` scope. The [scope inspector](https://code.visualstudio.com/api/language-extensions/syntax-highlight-guide#scope-inspector)
shows which theme rules apply. The editor may give two distinct scopes the same
color. Separately installed language servers may add semantic highlighting.

The extension contributes a [TextMate grammar](../editors/cursor/blood.tmLanguage.json),
[language configuration](../editors/cursor/language-configuration.json)
and [Blood Dark](../editors/cursor/blood-dark-color-theme.json).
It has no runtime dependencies, extension process, language server or network
requests. The editor supplies matching brackets, quote pairing, brace indentation
and the `//` line comment command. To use the standalone grammar in another
TextMate host, register it under `source.blood` with an Oniguruma-compatible engine.
Keep the [MIT notice](../THIRD_PARTY_NOTICES.md) with the grammar.

## Scope and limits

The grammar targets [Blood 0.0.28](https://github.com/anomalyco/blood/tree/c3b7430d145ebedb7248e0b92a86780d14c8c211/compiler/syntax/parse).
It preserves lexical state between lines. Delimiter rules protect comments,
plain and tagged strings, bytes, C strings, character literals, raw strings
and line-aligned triple quotes. Nested `${…}` expressions re-enter code mode.
Raw strings require the opener's hash count. `///` and `////` are doc lines.
The grammar recognizes a first-line shebang with or without a BOM.

| Example                             | TextMate behavior                                                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `obj.test`, `obj.if()`, `obj.r#mut` | A same-line dot selects a member or method, including keyword-shaped names. A newline between the dot and name loses this context.                                       |
| `if scope { … }` vs `scope { … }`   | Condition heads suppress the concurrency keyword. Grouping and intervening clauses can affect the heuristic.                                                             |
| `fn from<T>`, `f::<T>()`            | Local evidence identifies a declaration or generic call. Generic call lookahead examines up to 192 characters between angle brackets on one line.                        |
| `let view = 1`, `view x`            | Bindings and modifiers use surrounding tokens. Contextual words in other positions, especially across lines, may differ from parser roles.                               |
| `test "$name"`, `prop "$name"`      | A quoted name starting after the item word and whitespace on the same line keeps dollar forms as text. Unusual spacing or nested literals can fall back to string rules. |
| `@#1af`, `@derive(Eq)`              | A pin and an annotation have distinct scopes. Attributes consume the adjacent name and use ordinary rules for arguments.                                                 |
| `a.0.1`, `0x2Au32`                  | Numeric spelling and same-line tuple indices are lexical. Value bounds, type legality and escape scalar ranges require the compiler.                                     |

Malformed numeric words (`0b102`, `1.2u64`) and raw names beginning with
digits (`r#123`) use `invalid.illegal` scopes rather than lighting their
fragments as valid numbers. These are lexical cues, not compiler diagnostics;
a theme may choose its own presentation.

Incomplete multiline strings can color following lines until a closing
delimiter appears. A comment inside an interpolation or a `/* … */` sequence
is invalid Blood. The highlighter does not diagnose malformed syntax. Very
long lines may be left unstyled by the editor. VS Code's
[`editor.maxTokenizationLineLength` default](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/config/editorConfigurationSchema.ts)
is 20,000. The extension leaves editor limits unchanged.

## Verification and maintenance

```sh
node spec/cursor.mjs
node --test tests/cursor/*.test.mjs
node tests/cursor/corpus.mjs /path/to/blood-checkout
```

To update the theme, edit [the palette](../scripts/palette.mjs) or
[Cursor scope mapping](../scripts/cursor-theme.mjs), run `npm run sync`, then
`npm run check:sync`. The [theme tests](../tests/cursor/theme.test.mjs)
verify the foreground colors and italic style resolved by the TextMate
binary tokenizer. They check semantic selectors separately from that tokenizer.

The [bounded model](../spec/cursor.mjs) enumerates 1,607 stacks up to depth
six, with raw delimiters of zero to three hashes. It checks the allowed
transitions, return to enclosing modes, raw close thresholds and marker
classifications. Its inputs are abstract delimiter events. It makes no claim
about all possible source texts or the regex engine.

The [on-engine tests](../tests/cursor/grammar.test.mjs) replay these paths
with `vscode-textmate` and `vscode-oniguruma`. They include 139 tagged block
variants containing an isolated quote, which exposed a leak into the next
declaration in the upstream grammar. Marker probes include intentionally
incomplete syntax. Additional tests check UTF-16 offsets, saved-state replay
after edits, seeded malformed input, raw closing candidates, nested holes and
long near misses. Time limits are cooperative guards. The editor uses a compact
binary token representation, which avoids copying every ancestor scope at
each level of deep nesting.

The standalone corpus script reads all tracked Blood files from a local
checkout, verifies line coverage, Unicode boundaries and return to the outer
scope, and reports time and peak RSS. For release comparisons use the pinned
revision above. The repository's `npm run test:corpus` additionally compares
selected token categories to Tree-sitter. Neither check certifies every
classification. During a language update, review the compiler's
`parse/token/kinds.blood`, `parse/words.blood`, `parse/lex.blood`,
`parse/string/scan.blood` and `editor_drift_tests.blood`. Add counterexamples
to both editor and shared tests before changing rules. Keep the extension
version aligned with the root package.
