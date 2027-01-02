# Blood grammar

The grammar targets [Blood 0.0.30](https://github.com/anomalyco/blood/tree/c28f09053cb2fdabfd3bd6ee6aa8222ad3614309).
Start with the compiler's [syntax implementation](https://github.com/anomalyco/blood/tree/c28f09053cb2fdabfd3bd6ee6aa8222ad3614309/compiler/syntax)
when deciding how to interpret a construct. The language's own grammar in
`editors/tree-sitter` is the upstream source for this adaptation; the directory is identical at the
0.0.28 and 0.0.30 tags. The 0.0.30 parser also records whether attribute
parentheses were written. This doesn't change their highlight scopes. See the upstream licence
in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## Files and build

- `grammar.js` describes syntax, named fields, precedence and ambiguity.
- `src/scanner.c` checks context that a regular token rule cannot express.
- `tree-sitter.json` registers `.blood` and `.🩸` files with scope `source.blood`.
- Tree-sitter CLI **0.26.11** generates `src/parser.c`, `src/grammar.json`,
  `src/node-types.json` and the C headers under `src/tree_sitter`.
  The native language entry point is `tree_sitter_blood`, ABI **15**.

Use the C parser and scanner from the same revision. Tree-sitter assigns each
external token a number according to its position in `externals`. Mixing revisions
can send a valid token to the wrong parser rule. The [lexical model](../spec/lexical.md)
checks every scanner ID against the generated token table at compile time.

With a C11 compiler, Node and the pinned CLI on the path, run the following from
the root. A clean checkout should produce identical generated files.

```sh
tree-sitter generate --abi 15
git diff --exit-code -- src/
node spec/lexical.mjs
tree-sitter test
```

For a grammar change, review the generated diff and rebuild the WebAssembly
module with `npm run build:wasm` using the project's Wasm build environment.
Run `npm run check:wasm` to verify the module and source lock against a fresh
build. Native consumers can compile the checked-in sources without the generator.

## Changes to upstream syntax and tree shape

The unchanged authoring grammar generated with this CLI failed on 32 of 6,800
tracked Blood files. Replacing U+017F and U+212A in a temporary copy cleared
27 failures. The generated lexer had excluded both from complemented character
classes. Four files were declarative migration rules. The remaining failure
involved a block followed by `catch`.

| Construct                           | What a query can rely on                                                                                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `//`, `///`, `#!`                   | Separate line, documentation and shebang nodes stop before CR or LF. Explicit literal alternatives keep ſ and K in comments and characters.                                                                    |
| `Package`, `Workspace`, `Migration` | A `manifest_item` has field initializers. The grammar accepts a leading dot. These files use Blood data expressions.                                                                                           |
| Ordinary and triple-quoted strings  | Delimiters, text, escapes and dollar forms are visible children. `interpolation_expression` exposes its opening delimiter and closing brace around the expression.                                             |
| `test` and `prop` names             | Ordinary, block and raw names preserve literal dollars. Apparent interpolation bodies are text in this position.                                                                                               |
| Byte and C strings                  | Neither interpolates. `$$` represents two bytes in a byte string and an escape in a C string.                                                                                                                  |
| Raw literals                        | A complete literal is a single `raw_string`. An unmatched opener produces `unterminated_raw_string` through EOF and requires a never-emitted token, preserving an error without rescanning each nested opener. |
| `g@#c4ed1b22(1)`, `?1: u64`         | A lowercase hexadecimal pin touches its path. A `numbered_hole` has a number child and a type field.                                                                                                           |
| `fn(mut X, move Y) -> Z`            | The ownership markers are anonymous tokens, leaving the two input types in the tree.                                                                                                                           |
| `a + b()? catch { e => 1 } ?? c`    | The `catch_expr` covers the sum. Its result is the left operand of coalescing. The retired `as` cast has no dedicated node.                                                                                    |

Malformed numeric words are not split into apparently valid adjacent
expressions. For example, `0b102`, `0x1foo`, `1f16`, `1e-` and `1.2u64`
are one unstyled `invalid_number` inside a Tree-sitter error, and TextMate
uses its invalid lexical scope. Neither engine styles their numeric prefixes
as valid numbers. The compiler still owns integer magnitude, type inference
and diagnostic wording. Blood 0.0.30 improves diagnostic wording for invalid
radix suffixes and raw identifiers starting with digits; the accepted word
shapes tested here are unchanged. The [finite shape model](../spec/numeric.mjs)
replays 10,910 generated numeric words through both engines.

Two other changes protect the token boundaries used by editors.
The float `1.5__f32` is a single number. An integer suffix must touch the
final digit, as in `1__2u64`. In `fn f(x: u64) -> u64 ensures |y| y == x { x }`,
the last brace pair forms the function's `body`. Without the precedence rule
on `_fn_body`, the parser can attach that block to the contract as a constructor,
turning a local read into a field name. The [contract fixtures](../test/corpus/contracts.txt)
check the resulting trees, including bodyless signatures and pattern braces.

Contextual words require looking at their neighbors. In `try?`, the question
mark propagates a value named `try`. In `try?1: T`, the keyword takes a numbered
hole. A newline before `is:` can introduce a field. A detached `.Next =>` can
start a new arm after an `is` pattern. The scanner also distinguishes adjacent
unary minus from subtraction across a line break.

```blood
fn separate(x: i64) -> i64 {
    x
    -1
}

fn subtract(x: i64) -> i64 {
    x
    - 1
}
```

The first body has two statements. The second contains a single subtraction.
See [the contextual fixtures](../test/corpus/contextual.txt) for the expected
trees, including line-leading pipe closures.

## Limits and upgrades

The parser supports highlighting during edits. It accepts some invalid forms,
including optional separators between expressions, lax placement of documentation
and shebangs, mismatched block indentation and some invalid literal contents.
Only the compiler checks numeric bounds, type legality and manifest schemas.
An error node may affect highlighting beyond the malformed text.

Blood permits a literal NUL inside comments and character literals.
Tree-sitter CLI 0.26.11 can omit U+0000 from a character class, even when
the regular expression explicitly lists it as an alternative. That can end a
comment prematurely and expose apparent source code inside it. The grammar
splits a comment into runs joined by literal NUL tokens and gives a quoted
NUL its own lexical alternative. The generated lexer checks `!eof` when it
sees zero. Native hosts must pass the full source length, including bytes
after a NUL. The [lexical checks](../spec/lexical.md) exercise this distinction
for ordinary and documentation comments, shebangs, characters and string text.

External lookahead for closure headers, contextual names, detached arm dots and
literal holes in test names has a budget of 4,096 advances. The bounded delimiter
stack and recursive lookahead cap depth at 64. Plain content, actual raw literals
and some trivia scans can traverse the remaining input. A line-leading pipe
probe recognizes common parameter prefixes and lets the grammar check their
types. Atypical multiline headers, ambiguous constructors and spaced member
chains can differ from the compiler. These bounds do not guarantee a total
parse-time limit. Hosts should retain their own cancellation policy.

When updating Blood, pin the upstream commit and compare the authoring grammar,
scanner and tests together. Inspect changes in `compiler/syntax/parse`, especially
the token tables, word-position rules, line-prefix checks and string scanning.
Add a regression fixture before adapting a rule. Review changes to
`src/node-types.json` against [the highlight queries](queries.md). After the
checks above, run `npm run build` and `npm run test:corpus` with `BLOOD_SRC`
pointing at the matching clean Blood checkout. The corpus script pins the
expected revision and file count. Update both deliberately when changing targets.
