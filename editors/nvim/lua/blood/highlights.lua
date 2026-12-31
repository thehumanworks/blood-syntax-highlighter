-- Loaded once by the Blood ftplugin. Never replace Normal or a generic capture.
local api = vim.api
local palette = require("blood.palette")
local installed = {}

local function definition(name)
  local value = api.nvim_get_hl(0, { name = name, create = false })
  -- Some versions drop this flag when 'background' changes.
  value.default = nil
  return value
end

local function refresh()
  local active = vim.o.background == "dark" and vim.g.blood_dark ~= false and vim.g.blood_dark ~= 0
  for name, style in pairs(palette) do
    local current = definition(name)
    if active and not next(current) then
      api.nvim_set_hl(0, name, vim.tbl_extend("force", style, { default = true }))
      installed[name] = definition(name)
    elseif installed[name] and not vim.deep_equal(current, installed[name]) then
      installed[name] = nil
    elseif not active and installed[name] then
      api.nvim_set_hl(0, name, {})
      installed[name] = nil
    end
  end
end

local group = api.nvim_create_augroup("BloodSyntaxHighlights", {})
api.nvim_create_autocmd({ "VimEnter", "ColorScheme" }, { group = group, callback = refresh })
api.nvim_create_autocmd("OptionSet", { group = group, pattern = "background", callback = refresh })
refresh()
