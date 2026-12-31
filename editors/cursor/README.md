# Blood Syntax Highlighter

Open a `.blood` or `.🩸` file in Cursor or VS Code. Select **Blood** in the
language picker if an existing file association takes priority. Disable any
other extension that registers the `source.blood` grammar.

Try this in a new file.

```blood
/// Build a greeting.
fn greet(name: str) -> str {
    "Hello, ${name}!"
}
```

Your theme colors Blood's comments, strings, declarations, operators and
other language elements. You can toggle line comments with the editor's
**Toggle Line Comment** command. Brackets and quotes pair automatically
when the corresponding editor settings are enabled.

This extension provides a TextMate grammar for Blood 0.0.28. It runs without
a compiler, a language server or an extension process. Contextual keywords
and declaration roles are approximations. To inspect a token, use
**Developer: Inspect Editor Tokens and Scopes** and look for `source.blood`.

[Installation, testing and limitations](https://github.com/thehumanworks/blood-syntax-highlighter/blob/main/docs/cursor.md)

The grammar and language configuration adapt Blood's MIT-licensed editor
files. See `LICENSE.txt` and `THIRD_PARTY_NOTICES.md` in this extension.
