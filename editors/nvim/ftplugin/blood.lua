if vim.b.did_ftplugin then
  return
end
vim.b.did_ftplugin = 1

vim.bo.comments = ":///,://"
vim.bo.commentstring = "// %s"
vim.b.undo_ftplugin = "setlocal comments< commentstring<"

local ok, err = pcall(vim.treesitter.start, 0, "blood")
if ok then
  require("blood.highlights")
  vim.b.undo_ftplugin = vim.b.undo_ftplugin .. " | lua vim.treesitter.stop(0)"
else
  vim.notify_once(
    "Blood highlighting requires Neovim with Tree-sitter ABI 15 and the bundled parser and queries. "
      .. tostring(err),
    vim.log.levels.WARN
  )
end
