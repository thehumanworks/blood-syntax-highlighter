# Blood Syntax Highlighter

Open a `.blood` or `.🩸` file in Cursor or VS Code. Select **Blood** in the
language picker if an existing file association takes priority. Disable any
other extension that registers the `source.blood` grammar.

To use the bundled palette, run **Preferences: Color Theme** in the editor's
Command Palette and select **Blood Dark**. Installing the extension leaves
your current theme selected. Like other color themes, Blood Dark applies to
the whole editor window. Its syntax rules target Blood files. The theme
uses grey for matching brackets across all languages.

Try this in a new file.

```blood
/// Build a greeting.
fn greet(name: str) -> str {
    "Hello, ${name}!"
}
```

Blood Dark uses red for keywords and booleans, white for calls, muted warm
types, gold literals and italic grey comments. To toggle comments, use the editor's
**Toggle Line Comment** command. Brackets and quotes pair automatically
when the corresponding editor settings are enabled.

This extension provides a TextMate grammar and optional theme for Blood 0.0.30. It runs without
a compiler, a language server or an extension process. Contextual keywords
and declaration roles are approximations. To inspect a token, use
**Developer: Inspect Editor Tokens and Scopes** and look for `source.blood`.

[Installation, testing and limitations](https://github.com/thehumanworks/blood-syntax-highlighter/blob/main/docs/cursor.md)

The grammar and language configuration adapt Blood's MIT-licensed editor
files. See `LICENSE.txt` and `THIRD_PARTY_NOTICES.md` in this extension.
