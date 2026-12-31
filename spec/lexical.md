# Lexical boundary model

Run `node spec/lexical.mjs` at the repository root with Node and a C11 compiler on the path. Set `CC` to select the compiler. Regenerate the grammar first when editing `grammar.js`.

## Contract

In Blood 0.0.28, the lexer consumes `//` up to, and excluding, the first CR, LF or end of input. A third slash changes the token to a doc comment even if more slashes follow. Once the lexer accepts a leading `#!`, the same end rule applies. A CRLF pair therefore ends a comment at the CR. Unicode line and paragraph separators inside a comment remain text. The rules follow `lex_skip`, `lex_doc_push` and `lex_script_start` in `compiler/syntax/parse/lex.blood`.

Inside an ordinary string the plain content scanner stops before a double quote, a backslash, a dollar sign or end of input. All other scalars, including CR, LF, NUL and slashes, remain text. Escape, interpolation and delimiter rules then decide what to do with the boundary. Test and property names treat interpolations as plain text.

The alphabet consists of all 1,112,064 Unicode scalar values plus EOF. Tree-sitter presents zero in `lookahead` both at U+0000 and at EOF. The harness uses a cursor count for `lexer->eof`. A literal NUL leaves one input scalar to consume. The separate EOF case leaves none. Only surrogate code points are excluded from the Unicode sweep.

## Generated comment automaton

The driver maps each generated external symbol to its counterpart in `src/scanner.c` and emits C11 static assertions for all token indices. A reordered external declaration without the matching scanner change fails compilation.

The model uses the same generated `ts_lex` function, symbol numbers, lexical mode table and external token masks as the parser. To keep compilation small, the driver extracts those definitions from `src/parser.c`. It intercepts the lexer loop at `next_state` to record one transition. The generated predicates, token acceptance and state assignments still run. Accepting a token records the current boundary. A normal advance consumes one scalar. A skipped character or unrecognized transition fails the check.

After the introducer the reference machine has four states. Each accepts a token at its current position. Each stops on EOF, CR and LF.

| State              | Accepted token | Next on slash | Next on every other scalar |
| ------------------ | -------------- | ------------- | -------------------------- |
| First, after `//`  | line comment   | Doc           | Line                       |
| Line               | line comment   | Line          | Line                       |
| Doc                | doc comment    | Doc           | Doc                        |
| Script, after `#!` | shebang        | Script        | Script                     |

The checker locates the four corresponding generated states using the prefixes `//`, `//x`, `///` and `#!` from the initial parser mode. It checks that every non-recovery mode outside string fragments reaches First for `//` in its **internal** lexer. It then checks the accepting token and exact next state or stop for all four states on every scalar and EOF. Checking each scalar individually catches mistakes in the implementation of character class complements.

The introduction puts the two machines in corresponding states. If two states correspond, the checked transitions give the same accepted token and boundary. They either both stop or consume exactly one scalar and reach corresponding states. Induction on the remaining input gives equality of the token and consumed length on all finite suffixes. With UTF-8 input, consuming identical scalar sequences gives identical byte boundaries.

## Character literals and explicit NUL transitions

The internal lexer must distinguish a single scalar between apostrophes from an escape. Immediately after the opening apostrophe, CR, LF, an apostrophe and EOF stop the scan. Backslash enters the escape path. Every other scalar, including NUL, must lead to the same state that expects the closing apostrophe. After that closing apostrophe the lexer must accept exactly one `char` token and stop on every possible lookahead.

Tree-sitter 0.26.11 can drop NUL from a broad regular expression even if it appears as an explicit alternative. The grammar uses separate string literals for the NUL transitions. The driver checks the resulting DFA independently of the spelling of those grammar rules. Whole-token probes use explicit lengths so interior zeros cannot truncate the test itself. The probes include repeated NUL, control characters, hidden code inside comments, and representative character escapes. They do not exhaust all possible escape sequences.

## External string scanner

For every actual external mode enabling `string_content` outside recovery, the harness calls `tree_sitter_blood_external_scanner_scan` twice for every scalar and EOF. It checks a bare candidate and a candidate after one slash. The second probe tests the fragment loop, including `//` and `/$`. The four stop values must be left outside the fragment. All other scalars must advance once. The harness verifies the result symbol and marked length of successful scans.

For a bare delimiter the scanner may look ahead while attempting another token, as it does for a dollar in a test name. The harness checks rejection in that case and relies on Tree-sitter to rewind on rejection. This is exhaustive for these one-step contexts. Its extension to longer fragments relies on the scanner's stateless loop, which repeats the same predicate after each consumed scalar.

## Optional sanitizer run

With Clang and its sanitizer runtimes available on Linux or macOS, run

```sh
CC=clang node spec/lexical.mjs --sanitize
```

This compiles the lexical checks with AddressSanitizer and UndefinedBehaviorSanitizer, then runs a separate deterministic sample against the external scanner. The sample starts from seed `0x1a29304b` and varies 100,000 fragments, including truncated strings, comments, contextual words, NUL, invalid decode markers and runs of up to 8,192 code points. It also exercises 139 interpolation depths. Every fragment runs with every generated external-token mask. Every hundredth random case runs twice to check repeatability.

The harness rejects reads past the end, unmarked or out-of-range token boundaries, unexpected zero-width emissions and tokens absent from the current mask. It checks that each emitting token appears and every sentinel stays silent. A failure stops the run. This samples scanner behavior and memory access. It cannot prove memory safety for arbitrary inputs.

## Scope and checks

The driver assumes Tree-sitter CLI 0.26.11's generated C macros, ABI 15, valid UTF-8 and the standard lexer callback contract. A generator update requires reviewing the extracted sections and interception point. The proof begins at the introducer. It does not prove that the parser selects the correct mode in every context, or that every shebang or doc comment has legal placement. It does not cover error recovery, arbitrary external lookahead, nested holes, byte decoding or highlighting queries. The parser corpus checks representative complete inputs separately.

Negative controls on the original Blood 0.0.28 grammar fail at CR. Independently reintroducing the old generated exclusion of U+017F in the doc state fails at U+017F. A correct grammar must pass the model and parse tests for both U+017F and U+212A.
