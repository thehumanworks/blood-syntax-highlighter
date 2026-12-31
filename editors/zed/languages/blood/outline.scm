; Keep each dotted name, its separators and any intervening comments
; in one match so the outline emits only one entry per declaration.
(namespace_item "namespace" @context
  . [(identifier) @name (raw_identifier) @name "." @name (line_comment) (doc_comment)]+) @item
(fn_item "fn" @context
  . [(identifier) @name (raw_identifier) @name "." @name (line_comment) (doc_comment)]+) @item
(struct_item "struct" @context
  . [(identifier) @name (raw_identifier) @name "." @name (line_comment) (doc_comment)]+) @item
(enum_item "enum" @context
  . [(identifier) @name (raw_identifier) @name "." @name (line_comment) (doc_comment)]+) @item
(trait_item "trait" @context
  . [(identifier) @name (raw_identifier) @name "." @name (line_comment) (doc_comment)]+) @item
(type_item "type" @context
  . [(identifier) @name (raw_identifier) @name "." @name (line_comment) (doc_comment)]+) @item
(const_item "const" @context
  . [(identifier) @name (raw_identifier) @name "." @name (line_comment) (doc_comment)]+) @item
(service_item "service" @context
  . [(identifier) @name (raw_identifier) @name "." @name (line_comment) (doc_comment)]+) @item
(layer_item "layer" @context
  . [(identifier) @name (raw_identifier) @name "." @name (line_comment) (doc_comment)]+) @item
(bundle_item "bundle" @context
  . [(identifier) @name (raw_identifier) @name "." @name (line_comment) (doc_comment)]+) @item
(impl_item
  "impl" @context
  trait: (type_path) @name
  "for" @context
  type: (_) @context.extra) @item
(test_item ["test" "prop"] @context
  name: [(string) (block_string) (raw_string)] @name) @item
(manifest_item ["Package" "Workspace" "Migration"] @name) @item
