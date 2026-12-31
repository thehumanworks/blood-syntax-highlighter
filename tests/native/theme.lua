local api = vim.api
local mode = vim.env.BLOOD_TEST_MODE
local function group(name)
  return api.nvim_get_hl(0, { name = name, create = false })
end

vim.o.termguicolors = true
vim.o.background = mode == "light" and "light" or "dark"
if mode == "off" then
  vim.g.blood_dark = false
elseif mode == "light" then
  -- User preferences set before the first Blood file is opened.
  api.nvim_set_hl(0, "@keyword.blood", { link = "String" })
  api.nvim_set_hl(0, "@lsp.type.keyword.blood", { fg = "#aabbcc" })
end

local generic = {}
api.nvim_create_autocmd("BufReadPre", {
  once = true,
  callback = function()
    for _, name in ipairs({ "Normal", "@keyword", "@lsp.type.type", "@string.lua" }) do
      generic[name] = group(name)
    end
  end,
})

local function json(path)
  return vim.json.decode(table.concat(vim.fn.readfile(path), "\n"))
end

-- Compare the actual rendered cells to reference marks with known RGB values.
local function check_cells()
  local ns = api.nvim_create_namespace("BloodTest")
  local theme, fixture = json("theme.json"), json("roles.json").lines
  vim.treesitter.get_parser(0):parse()
  vim.cmd("redraw!")
  local cells = {}
  local function_color
  for row, line in ipairs(fixture) do
    local col = 0
    for _, pair in ipairs(line) do
      local role, text = pair[1], pair[2]
      if role ~= vim.NIL then
        local name = "@" .. role .. ".blood"
        local actual = group(name)
        assert(actual.fg == tonumber(theme[role]:sub(2), 16), name)
        local ref = "BloodReference" .. role:gsub("%.", "_")
        local italic = role:match("^comment") ~= nil
        api.nvim_set_hl(0, ref, { fg = theme[role], ctermfg = actual.ctermfg, italic = italic })
        local color = vim.fn.screenattr(row, col + 1)
        if role == "function" then
          function_color = color
        end
        table.insert(cells, { row, col + 1, color, name })
        api.nvim_buf_set_extmark(0, ns, row - 1, col, {
          end_col = col + #text, hl_group = ref, priority = 500,
        })
      end
      col = col + #text
    end
  end
  vim.cmd("redraw!")
  for _, cell in ipairs(cells) do
    assert(vim.fn.screenattr(cell[1], cell[2]) == cell[3], cell[4])
  end
  api.nvim_buf_clear_namespace(0, ns, 0, -1)

  -- A simulated semantic mark should win over the first keyword, as in LSP.
  api.nvim_buf_set_extmark(0, ns, 0, 0, {
    end_col = 1,
    hl_group = "@lsp.type.method.blood",
    priority = vim.hl.priorities.semantic_tokens,
  })
  vim.cmd("redraw!")
  assert(vim.fn.screenattr(1, 1) == function_color)
  api.nvim_buf_clear_namespace(0, ns, 0, -1)
end

local function check()
  assert(vim.bo.filetype == "blood")
  assert(next(generic))
  for name, before in pairs(generic) do
    assert(vim.deep_equal(before, group(name)), "changed unrelated group " .. name)
  end
  if mode == "off" then
    assert(not next(group("@function.blood")))
    assert(not next(group("@lsp.type.function.blood")))
  elseif mode == "light" then
    assert(not next(group("@function.blood")))
    vim.o.background = "dark"
    assert(group("@function.blood").fg == 0xffffff)
    assert(group("@keyword.blood").link == "String")
    assert(group("@lsp.type.keyword.blood").fg == 0xaabbcc)
    vim.o.background = "light"
    assert(not next(group("@function.blood")))
    assert(group("@keyword.blood").link == "String")
  else
    check_cells()
    assert(group("@lsp.type.method.blood").fg == 0xffffff)
    assert(group("@lsp.type.type.blood").fg == 0xa8a195)
    assert(group("@lsp.type.namespace.blood").fg == 0xe3e1dd)
    assert(group("@lsp.type.keyword.blood").fg == 0xdc1f3a)
    assert(group("@lsp.type.comment.blood").italic)
    assert(group("@lsp.typemod.variable.readonly.blood").fg == 0xa8a195)
    api.nvim_set_hl(0, "@keyword.blood", { fg = "#abcdef" })
    vim.o.background = "light"
    assert(group("@keyword.blood").fg == 0xabcdef)
    assert(not next(group("@lsp.type.method.blood")))
    -- Explicitly loading a new colorscheme clears local highlight definitions.
    vim.o.background = "dark"
    vim.cmd("colorscheme default")
    assert(group("@keyword.blood").fg == 0xdc1f3a)
  end
  vim.fn.writefile({ mode }, "passed")
end

-- OptionSet is suppressed during startup. Exercise real background transitions.
api.nvim_create_autocmd("VimEnter", {
  once = true,
  callback = function()
    vim.schedule(function()
      local ok, err = xpcall(check, debug.traceback)
      if not ok then
        api.nvim_err_writeln(err)
        vim.cmd("cquit!")
      end
      vim.cmd("qa!")
    end)
  end,
})
