; Preserve this order. Later rules specialize equal spans, such as a
; property used as the callee in x.read(). See docs/queries.md.
[(line_comment) (shebang)] @comment
(doc_comment) @comment.documentation

; Capture each piece of a string separately. Interpolated expressions
; then use precisely the same rules as expressions outside strings.
["\"" "\"\"\"" "b\"" "c\"" (string_content) (string_dollar_raw)
 (raw_string) (unterminated_raw_string)] @string
[(escape_sequence) (string_dollar)] @string.escape
(interpolation_name) @string.special
(char) @character
(number) @number
(boolean) @boolean

[
  (visibility) (quote_open)
  "namespace" "struct" "enum" "const" "test" "prop" "trait" "impl" "type"
  "service" "shareable" "extern" "default" "layer" "bundle" "linear" "dyn"
  "requires" "ensures" "needs" "fails" "where" "let" "mut" "move" "view"
  "is" "in" "from" "catch" "provide" "defer" "errdefer" "fn"
  "if" "else" "match" "loop" "while" "for" "continue" "return" "break"
  "try" "assert" "fail" "scope" "fork" "all" "race" "race_ok" "with_timeout"
] @keyword

[
  "+" "-" "*" "/" "%" "&" "|" "^" "!" "~" ".." "..=" "..." "->" "=>"
  "==" "!=" "<=" ">=" "<<" ">>" "&&" "||" "??" "+=" "-=" "*=" "/=" "%="
  "&=" "|=" "^=" "<<=" ">>=" "=" "<" ">" "?"
] @operator
["(" ")" "[" "]" "{" "}"] @punctuation.bracket
["," ";" ":" "::" "."] @punctuation.delimiter
(type_parameters ["<" ">"] @punctuation.bracket)
(type_arguments ["<" ">"] @punctuation.bracket)
(interpolation_expression . "${" @punctuation.special)
(interpolation_expression "}" @punctuation.special .)
(numbered_hole "?" @punctuation.special)
(dollar_hole "$" @punctuation.special)
(dollar_hole name: (identifier) @string.special.symbol)

; Only attributes themselves get this style. Values keep their own roles.
["@" (pin)] @attribute
(attribute [(identifier) (raw_identifier)] @attribute)
(attribute_argument key: [(identifier) (raw_identifier)] @property)

; Declarations and type annotations. Repeated fields on dotted names
; require matching the direct children, without a name field constraint.
(namespace_item [(identifier) (raw_identifier)] @module)
(const_item [(identifier) (raw_identifier)] @constant)
(struct_item [(identifier) (raw_identifier)] @type)
(enum_item [(identifier) (raw_identifier)] @type)
(trait_item [(identifier) (raw_identifier)] @type)
(type_item [(identifier) (raw_identifier)] @type)
(service_item [(identifier) (raw_identifier)] @type)
(layer_item [(identifier) (raw_identifier)] @type)
(bundle_item [(identifier) (raw_identifier)] @type)
(type_parameter name: [(identifier) (raw_identifier)] @type)
(type_segment [(identifier) (raw_identifier)] @type)
[(scalar_type) (self_type)] @type.builtin
((type_path . (type_segment (identifier) @type.builtin (type_arguments)) .)
  (#any-of? @type.builtin "simd" "buf"))
(brace_list [(identifier) (raw_identifier)] @type)
(from_clause (brace_list [(identifier) (raw_identifier)] @variable))
(from_clause [(identifier) (raw_identifier)] @variable)

; The only direct dots of fn_item are declaration path separators.
; Any name before such a dot is a qualifier, even across comments.
(fn_item [(identifier) (raw_identifier)] @function)
(fn_item [(identifier) (raw_identifier)] @variable ".")

(parameter name: [(identifier) (raw_identifier)] @variable.parameter)
(closure_parameter name: [(identifier) (raw_identifier)] @variable.parameter)
(closure_type_parameter name: [(identifier) (raw_identifier)] @variable.parameter)
(block_params [(identifier) (raw_identifier)] @variable.parameter)
(loop_state name: [(identifier) (raw_identifier)] @variable)
(let_member name: [(identifier) (raw_identifier)] @variable)
(self) @variable.builtin

; Anchor the first segment once. Match every later segment, even across
; comments. An adjacent sibling anchor loses names on Neovim 0.11.6.
(path . (path_segment name: (_) @variable))
(path . (path_segment) (path_segment name: (_) @property))
(member_expr "." property: [(identifier) (raw_identifier) (tuple_index)] @property)
(applied_member_expr "." property: [(identifier) (raw_identifier) (tuple_index)] @property)
(field name: [(identifier) (raw_identifier)] @property)
(field_initializer name: [(identifier) (raw_identifier)] @property)
(argument label: [(identifier) (raw_identifier)] @property)
(scope_expr option: (identifier) @property)
(fails_clause (path (path_segment name: (_) @type)))
(tagged_string tag: (path (path_segment name: (_) @tag) .))

; A member or the final name in a path can be called directly, with
; generics, or with a trailing closure and no parentheses. The property
; field belongs exclusively to member_expr and applied_member_expr.
(call_expr function: [
  (primary (path (path_segment name: (_) @function.call) .))
  (_ property: [(identifier) (raw_identifier)] @function.call)
])
(generic_call_expr function: [
  (primary (path (path_segment name: (_) @function.call) .))
  (_ property: [(identifier) (raw_identifier)] @function.call)
])
(call_block_expr function: [
  (path (path_segment name: (_) @function.call) .)
  (_ property: [(identifier) (raw_identifier)] @function.call)
  (applied_head [
    (primary (path (path_segment name: (_) @function.call) .))
    (_ property: [(identifier) (raw_identifier)] @function.call)
  ])
])

(manifest_item ["Package" "Workspace" "Migration"] @constructor)
(variant name: [(identifier) (raw_identifier)] @constructor)
(implicit_variant [(identifier) (raw_identifier) (tuple_index)] @constructor)
(construct_expr [
  (path (path_segment name: (_) @constructor) .)
  (_ property: [(identifier) (raw_identifier)] @constructor)
  (applied_head [
    (primary (path (path_segment name: (_) @constructor) .))
    (_ property: [(identifier) (raw_identifier)] @constructor)
  ])
])
