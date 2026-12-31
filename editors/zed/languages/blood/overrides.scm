; Scope double-quote pairing in config.toml. End-of-line comments include
; the cursor position immediately after the final character.
[(string) (raw_string) (block_string) (bytes_string) (c_string) (char)] @string
[(line_comment) (doc_comment) (shebang)] @comment.inclusive
