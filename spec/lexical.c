#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "scanner.c"

#define REQUIRE(expr)                                                        \
  do {                                                                       \
    if (!(expr)) {                                                           \
      fprintf(stderr, "lexical model line %d, U+%04X, failed %s\n",          \
              __LINE__, (unsigned)scalar, #expr);                            \
      exit(EXIT_FAILURE);                                                    \
    }                                                                        \
  } while (0)

// A literal U+0000 has the same lookahead value as EOF. Only the cursor,
// represented by remaining here, can distinguish them.
enum { END_OF_INPUT = 0x110000 };
static int scalar;
static int successor;
static int remaining;
static bool at_end(const TSLexer *lexer) {
  (void)lexer;
  return remaining == 0;
}
static void ignore_end(TSLexer *lexer) { (void)lexer; }

// Intercept the generated lexer's back edge after one transition. All
// generated predicates, ACCEPT_TOKEN, ADVANCE and ADVANCE_MAP are unchanged.
// -1 denotes a terminal state, -2 a skipped character (forbidden here).
#undef START_LEXER
#define START_LEXER()                     \
  bool result = false, skip = false;      \
  bool eof = false;                       \
  int32_t lookahead = lexer->lookahead;   \
  goto start;                             \
  next_state:                             \
  successor = skip ? -2 : state;          \
  return result;                          \
  start:
#include "automaton.h"

static int transition(int from, int c, TSSymbol required) {
  remaining = c != END_OF_INPUT;
  TSLexer lexer = {.lookahead = remaining ? c : 0,
                   .eof = at_end, .mark_end = ignore_end};
  REQUIRE(from >= 0);
  successor = -1;
  bool accepted = ts_lex(&lexer, (TSStateId)from);
  if (required) REQUIRE(accepted && lexer.result_symbol == required);
  return successor;
}

static int after_pair(int start, int a, int b) {
  int end = transition(transition(start, a, 0), b, 0);
  REQUIRE(end >= 0);
  return end;
}

static void lines(void) {
  int initial = ts_lex_modes[1].lex_state;
  int first = after_pair(initial, '/', '/');
  int doc = transition(first, '/', sym_line_comment);
  int line = transition(first, 'x', sym_line_comment);
  int script = after_pair(initial, '#', '!');
  for (int i = 1; i < STATE_COUNT; ++i) {
    TSLexerMode mode = ts_lex_modes[i];
    if (!ts_external_scanner_states[mode.external_lex_state][ts_external_token_string_content])
      REQUIRE(after_pair(mode.lex_state, '/', '/') == first);
  }
  for (scalar = 0; scalar <= END_OF_INPUT; ++scalar) {
    if (scalar >= 0xd800 && scalar <= 0xdfff) continue;
    bool stop = scalar == END_OF_INPUT || scalar == '\n' || scalar == '\r';
    REQUIRE(transition(first, scalar, sym_line_comment) ==
            (stop ? -1 : scalar == '/' ? doc : line));
    REQUIRE(transition(line, scalar, sym_line_comment) == (stop ? -1 : line));
    REQUIRE(transition(doc, scalar, sym_doc_comment) == (stop ? -1 : doc));
    REQUIRE(transition(script, scalar, sym_shebang) == (stop ? -1 : script));
  }
}

// Find the generated mode for a character literal. Check the same entry
// transition wherever a non-recovery mode can begin such a token.
static int character_mode(void) {
  int start = -1;
  int inside = -1;
  for (int i = 1; i < STATE_COUNT; ++i) {
    TSLexerMode mode = ts_lex_modes[i];
    if (ts_external_scanner_states[mode.external_lex_state][ts_external_token_string_content])
      continue;
    int dest = transition(mode.lex_state, '\'', 0);
    if (dest < 0) continue;
    if (start < 0) {
      start = mode.lex_state;
      inside = dest;
    }
    REQUIRE(dest == inside);
  }
  REQUIRE(start >= 0);
  return start;
}

static void characters(int start) {
  int inside = transition(start, '\'', 0);
  int close = transition(inside, 'x', 0);
  int escape = transition(inside, '\\', 0);
  int done = transition(close, '\'', 0);
  REQUIRE(escape >= 0 && escape != close);
  for (scalar = 0; scalar <= END_OF_INPUT; ++scalar) {
    if (scalar >= 0xd800 && scalar <= 0xdfff) continue;
    bool invalid = scalar == END_OF_INPUT || scalar == '\n' ||
                   scalar == '\r' || scalar == '\'';
    int expected = invalid ? -1 : scalar == '\\' ? escape : close;
    REQUIRE(transition(inside, scalar, 0) == expected);
    REQUIRE(transition(close, scalar, 0) == (scalar == '\'' ? done : -1));
    REQUIRE(transition(done, scalar, sym_char) == -1);
  }
}

// Feed whole ASCII tokens, including embedded NUL. Use array lengths instead
// of strlen so that every byte before the expected boundary is checked.
static void token(int state, const char *bytes, size_t n, int following,
                  TSSymbol symbol) {
  for (size_t i = 0; i < n; ++i) {
    scalar = (unsigned char)bytes[i];
    state = transition(state, scalar, 0);
    REQUIRE(state >= 0);
  }
  scalar = following;
  REQUIRE(transition(state, following, symbol) == -1);
}

#define TOKEN(mode, text, following, sym) \
  token(mode, text, sizeof(text) - 1, following, sym)

static void samples(int character) {
  int initial = ts_lex_modes[1].lex_state;
  TOKEN(initial, "#!blood\0\0\tignored", '\r', sym_shebang);
  TOKEN(initial, "//\0/ fn hidden() {}", '\n', sym_line_comment);
  TOKEN(initial, "///\0doc\0\1\177", '\r', sym_doc_comment);
  TOKEN(initial, "////\0", END_OF_INPUT, sym_doc_comment);
  TOKEN(initial, "//\0", END_OF_INPUT, sym_line_comment);
  TOKEN(character, "'\0'", END_OF_INPUT, sym_char);
  TOKEN(character, "'\1'", ' ', sym_char);
  TOKEN(character, "'\\0'", ' ', sym_char);
  TOKEN(character, "'\\n'", '\r', sym_char);
  TOKEN(character, "'\\r'", '\n', sym_char);
  TOKEN(character, "'\\x00'", 0, sym_char);
  TOKEN(character, "'\\u{0}'", ' ', sym_char);
  TOKEN(character, "'\\''", ' ', sym_char);
  TOKEN(character, "'\\\\'", ' ', sym_char);
}

static int consumed;
static int marked;
static void advance(TSLexer *lexer, bool skip) {
  REQUIRE(!skip && !at_end(lexer) && consumed < 2);
  ++consumed;
  --remaining;
  lexer->lookahead = remaining ? scalar : 0;
}
static void mark(TSLexer *lexer) { marked = consumed; }

static void fragment(int prefix, const bool *symbols) {
  remaining = prefix + (scalar != END_OF_INPUT);
  TSLexer lexer = {.lookahead = prefix ? '/' : remaining ? scalar : 0, .eof = at_end,
                   .advance = advance, .mark_end = mark};
  consumed = 0;
  marked = -1;
  bool found = tree_sitter_blood_external_scanner_scan(NULL, &lexer, symbols);
  int length = prefix + (scalar != END_OF_INPUT && scalar != '"' &&
                         scalar != '\\' && scalar != '$');
  REQUIRE(found == (length > 0));
  if (found) {
    REQUIRE(lexer.result_symbol == ts_external_token_string_content);
    REQUIRE(consumed == length && marked == length);
  }
}

static void fragments(void) {
  size_t checked = 0;
  size_t modes = sizeof(ts_external_scanner_states) / sizeof(ts_external_scanner_states[0]);
  for (size_t i = 0; i < modes; i++) {
    const bool *symbols = ts_external_scanner_states[i];
    if (!symbols[ts_external_token_string_content] || symbols[ts_external_token__error_sentinel]) continue;
    ++checked;
    for (scalar = 0; scalar <= END_OF_INPUT; ++scalar) {
      if (scalar >= 0xd800 && scalar <= 0xdfff) continue;
      fragment(0, symbols);
      fragment(1, symbols);
    }
  }
  REQUIRE(checked > 0);
  printf("Checked %zu external fragment modes\n", checked);
}

#ifdef BLOOD_SANITIZE
// This deterministic stress test samples the real external scanner. It also
// includes a decoding-error value outside the fragment model's alphabet.
#define LENGTH(xs) (sizeof(xs) / sizeof((xs)[0]))
static uint32_t seed = 0x1a29304b;
static int32_t input[8192];
static size_t offset, length, boundary, calls, hits[EXTERNAL_TOKEN_COUNT];

static uint32_t draw(void) {
  seed ^= seed << 13;
  seed ^= seed >> 17;
  seed ^= seed << 5;
  return seed;
}

static bool stream_end(const TSLexer *lexer) {
  (void)lexer;
  return offset == length;
}

static void stream_next(TSLexer *lexer, bool skip) {
  (void)skip;
  REQUIRE(offset < length);
  ++offset;
  lexer->lookahead = offset < length ? input[offset] : 0;
}

static void stream_mark(TSLexer *lexer) {
  (void)lexer;
  boundary = offset;
}

// Zero represents rejection. Otherwise combine the token ID and boundary
// so a repeated scan must return exactly the same token at the same offset.
static size_t scan_once(const bool *symbols) {
  offset = 0;
  boundary = SIZE_MAX;
  scalar = length ? input[0] : 0;
  TSLexer lexer = {.lookahead = scalar, .eof = stream_end,
                   .advance = stream_next, .mark_end = stream_mark,
                   .result_symbol = UINT16_MAX};
  ++calls;
  if (!tree_sitter_blood_external_scanner_scan(NULL, &lexer, symbols)) return 0;
  uint16_t token = lexer.result_symbol;
  REQUIRE(token < EXTERNAL_TOKEN_COUNT && symbols[token]);
  REQUIRE(boundary <= offset);
  if (boundary == 0) {
    REQUIRE(token == APPLIED_END || token == APPLIED_LBRACE ||
            token == TYPE_ARG_NL || token == TAG_OPEN);
  }
  ++hits[token];
  return (1u + token) * (LENGTH(input) + 1u) + boundary;
}

static void scan_all_modes(bool repeat) {
  for (size_t m = 0; m < LENGTH(ts_external_scanner_states); ++m) {
    const bool *symbols = ts_external_scanner_states[m];
    size_t first = scan_once(symbols);
    if (repeat) REQUIRE(first == scan_once(symbols));
  }
}

static void stress_scanner(void) {
  const char *prefixes[] = {
    "", "$", "${", "${\"", "r", "r##\"", "r#######", "r#fn", "\n.", "\n-",
    "\n|", "\n|arg: ", "\n|arg,", "\n|x|", "\n|mut a", " {", " { x: ",
    " { a => ", " { => ", "{ mut x: $(x)", ".", "\n//", "..", "\n.Upper",
    " ", "   .Next => ", "catch(", "try?", "try ||", "try || ->", "view\n",
    "view//", "fail?", "\nis:", "\ncatch", "\nfoo", "!", "\"", "(", "[",
    "{}", "r\"text\"", "${\"text\"}", "\n\t", "${r##\"x\"##}",
    " { f: fn(A) -> B => ", " { x: $(", "${b\"", "${c\"", "${r#",
    "\nview", "\nfails", "\nfrom",
  };
  const int32_t alphabet[] = {
    0, -1, '\\', '"', '\'', '\r', '\n', '\f', '\v', '\t', ' ', ' ', '/',
    '/', '*', '*', '=', '>', '<', '-', '0', '1', '(', ')', '[', ']', '{',
    '}', 'r', 'b', 'c', '#', 'a', 'f', 'X', 'v', 'x', '_', '$', '{', '}',
    '"', '"', '.', ',', '|', ':', ';', '!', '?', 0x1f680, 0x17f, 0x212a,
    0x200b, 0x2060, 0x10ffff,
  };
  for (size_t i = 0; i < 100000; ++i) {
    const char *p = prefixes[draw() % LENGTH(prefixes)];
    length = 0;
    while (*p) input[length++] = *p++;
    size_t n = draw() % 64;
    if (i % 500 == 0) n = LENGTH(input) - length;
    for (size_t j = 0; j < n; ++j) input[length++] = alphabet[draw() % LENGTH(alphabet)];
    scan_all_modes(i % 100 == 0);
  }
  for (size_t depth = 1; depth < 140; ++depth) {
    length = 0;
    for (size_t j = 0; j < depth; ++j) {
      input[length++] = '$';
      input[length++] = '{';
      input[length++] = '"';
    }
    for (size_t j = 0; j < depth; ++j) {
      input[length++] = '"';
      input[length++] = '}';
    }
    scan_all_modes(false);
  }
  for (int i = 0; i < EXTERNAL_TOKEN_COUNT; ++i) {
    bool sentinel = i == NO_POSTFIX_OPEN || i == NO_POSTFIX_BRACE ||
                    i == NO_DETACHED_DOT || i == NO_MEMBER_DOT ||
                    i == INVALID_LITERAL || i == ERROR_SENTINEL;
    REQUIRE((hits[i] == 0) == sentinel);
  }
  printf("Checked %zu scanner calls across %zu modes\n",
         calls, LENGTH(ts_external_scanner_states));
}
#endif

int main(void) {
  lines();
  int character = character_mode();
  characters(character);
  samples(character);
  fragments();
  puts("Checked comments, characters and string fragments on 1112064 Unicode scalars plus EOF");
#ifdef BLOOD_SANITIZE
  stress_scanner();
#endif
  return 0;
}
