# Blood capture rules

[The canonical query](../queries/highlights.scm) matches the grammar shipped
with this project. Load that grammar and query together. The browser, shell
and Neovim use the same capture names. Zed uses a generated copy. Cursor has
a separate [TextMate grammar](architecture.md#why-cursor-has-a-separate-grammar).

## Reading the colors

| Syntax                                                                            | Capture                                                               |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Line comments and script headers                                                  | `comment`                                                             |
| Documentation comments beginning with `///`                                       | `comment.documentation`                                               |
| Declaration and control words in keyword position                                 | `keyword`                                                             |
| Namespace declarations                                                            | `module`                                                              |
| Type declarations, annotations, type parameters and service names                 | `type`                                                                |
| Scalars, `Self`, and unqualified type heads `buf<…>` and `simd<…>`                | `type.builtin`                                                        |
| Function names and calls                                                          | `function`, `function.call`                                           |
| Variants, struct constructors and manifest heads                                  | `constructor`                                                         |
| Constant declarations                                                             | `constant`                                                            |
| Ordinary names, `self` and parameter declarations                                 | `variable`, `variable.builtin`, `variable.parameter`                  |
| Member access, tuple indexes, fields and argument labels                          | `property`                                                            |
| Attribute names, their `@` and hash pins                                          | `attribute`                                                           |
| Numeric, boolean and character literals                                           | `number`, `boolean`, `character`                                      |
| Tagged string heads                                                               | `tag`                                                                 |
| String text and delimiters, escapes and short interpolations like `$value`        | `string`, `string.escape`, `string.special`                           |
| The name of a quote hole like `$expr`                                             | `string.special.symbol`                                               |
| Operators including comparison signs                                              | `operator`                                                            |
| Brackets including generic angles, separators and interpolation or splice markers | `punctuation.bracket`, `punctuation.delimiter`, `punctuation.special` |

The parser supplies syntactic roles. For example, `Option.Some(x)` has the
shape of a member call, so `Some` gets `function.call`. The explicit variant
`.Some(x)` and constructor `Option.Some { value: x }` both give `Some` the
`constructor` capture. References to constants and parameters look like other
ordinary names. Resolving a reference to its declaration needs semantic data.

Interpolated expressions in ordinary and block strings use the usual code
rules. In `"total ${cart.sum()}"` the opening `${` and closing `}` are
`punctuation.special`. The method name is `function.call`. Raw strings and
character literals each have a single span. Test titles preserve dollar text.
Recovery during editing can leave incomplete syntax unstyled.

## Maintaining the queries

Highlight patterns target a lexical leaf or a wrapper around one token at
the same range. This keeps strings, attributes and composite types from
covering unrelated expressions. Each match emits one capture. For identical
ranges, the browser and shell take the highest pattern index. For example,
`x.read()` produces `property` followed by `function.call` on `read`.

Editor themes can group distinct captures under the same color.
[Neovim](https://neovim.io/doc/user/treesitter/#treesitter-highlight-groups)
supports fallback to less specific names. [Zed](https://zed.dev/docs/extensions/languages#syntax-highlighting)
uses the last available style in its [capture stack](https://github.com/zed-industries/zed/blob/v1.33.0/crates/language/src/buffer.rs#L4196-L4217).
The sync script preserves pattern order and maps five names.

| Canonical name          | Zed                |
| ----------------------- | ------------------ |
| `comment.documentation` | `comment.doc`      |
| `variable.builtin`      | `variable.special` |
| `function.call`         | `function`         |
| `module`                | `variable`         |
| `character`             | `string`           |

A declaration like `fn A.b.c()` has three direct name children. Only the
last lacks a later direct dot separator. In an expression path, the
[first named child](https://tree-sitter.github.io/tree-sitter/using-parsers/queries/2-operators.html#anchors)
is the base. The property rule anchors that first segment and captures each
later segment, even across comments. Requiring an immediate named predecessor
lost the third and subsequent segments of `std.sys.Clock.Fixed` on Neovim
0.11.6. The native plugin test checks these positions after an edit.

Two structural constraints limit the work on deeply nested expressions.
The member patterns require their own direct dot token before the property.
The interpolation patterns anchor the opening and closing delimiters to
opposite edges of the expression. Every complete member and interpolation
has those tokens in the grammar. Separate tests check comments at the
boundaries, recovery during typing and both query cursor APIs on chains
and interpolations of depth 2,048.

After editing a query, regenerate the editor copies and exercise both the
model and the compiled grammar. Run these commands from the project root
with dependencies installed and the matching Wasm built.

```sh
npm run sync
npm run check:sync
node spec/queries.mjs
node --test tests/queries/*.test.mjs
tree-sitter test
```

[The model](../spec/queries.mjs) explores all reachable states of the
abstract name and comment sequences. It checks the separation of distinct
leaf intervals under parent containment and the order independence of
maximum priority. Its premises include valid tree geometry and the grammar's
direct sibling structure. [Runtime tests](../tests/queries/shared.test.mjs)
check those assumptions on examples, exercise every highlight pattern,
compare editor capture order to the independent priority model and cover
516 short combinations of names, comments and generic headers. With the
Tree-sitter CLI installed, they also compare native UTF-8 byte positions
against the Wasm captures after converting UTF-16 offsets. The shared
[fixture](../tests/queries/roles.json) describes all 27 roles as pairs of
scope and source text. Its null entries represent unstyled whitespace.
The fixtures test syntax and can contain unresolved symbols.

The Tree-sitter 0.26.11 CLI's optional [capture check](https://tree-sitter.github.io/tree-sitter/cli/highlight.html#--check)
has a smaller vocabulary than this project. It flags `function.call` and
`character`. These names match Neovim's call and character groups. The CLI
accepts them in queries and in its highlight tests.
