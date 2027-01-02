local ts = vim.treesitter
local api = vim.api
local function equal(actual, expected, where)
  assert(actual == expected, ("%s expected %s, got %s"):format(where, tostring(expected), tostring(actual)))
end

local function parse()
  return ts.get_parser(0):parse()[1]:root()
end

local function check_start()
  equal(vim.bo.filetype, "blood", "filetype")
  equal(vim.bo.commentstring, "// %s", "comment string")
  assert(ts.highlighter.active[api.nvim_get_current_buf()], "no active highlighter")
  assert(not parse():has_error(), "unexpected syntax errors")
end

local function read(path)
  return table.concat(vim.fn.readfile(path), "\n")
end

local fixture = vim.json.decode(read("roles.json")).lines
local zed = {
  ["comment.documentation"] = "comment.doc",
  ["variable.builtin"] = "variable.special",
  ["function.call"] = "function",
  module = "variable",
  character = "string",
}

local function query(name)
  return ts.query.parse("blood", read("zed/languages/blood/" .. name .. ".scm"))
end

check_start()
for _, file in ipairs({ "parser/blood.so", "queries/blood/highlights.scm" }) do
  local installed = vim.fn.stdpath("data") .. "/site/pack/blood/start/blood/" .. file
  equal(api.nvim_get_runtime_file(file, false)[1], installed, "resolved " .. file)
end
equal(vim.bo.fileformat, "dos", "newline detection")
local tree = parse()
for name, required in pairs({
  brackets = { "open", "close" },
  indents = { "indent", "outdent" },
  outline = { "item", "name" },
  overrides = { "string", "comment.inclusive" },
}) do
  local q, seen = query(name), {}
  for id in q:iter_captures(tree, 0) do
    seen[q.captures[id]] = true
  end
  for _, role in ipairs(required) do
    assert(seen[role], name .. " failed to match @" .. role)
  end
end

-- The shared fixture uses short ASCII lines, one byte per screen column.
-- Every capture has a distinct color to expose wrong winners on tied spans.
local highlights = assert(ts.query.get("blood", "highlights"))
vim.o.termguicolors = true
for id, name in ipairs(highlights.captures) do
  api.nvim_set_hl(0, "@" .. name .. ".blood", { fg = id * 123457, ctermfg = id })
end
vim.cmd("redraw!")

local function check_roles(q, mapping)
  local actual = {}
  for id, node in q:iter_captures(tree, 0) do
    local row, start, stop_row, stop = node:range()
    equal(row, stop_row, "fixture capture line")
    actual[row] = actual[row] or {}
    for col = start, stop - 1 do
      actual[row][col] = q.captures[id]
    end
  end
  local colors = {}
  for row, line in ipairs(fixture) do
    local col = 0
    for _, pair in ipairs(line) do
      local role, text = pair[1], pair[2]
      local expected = role ~= vim.NIL and (mapping[role] or role) or nil
      for i = 1, #text do
        local where = ("line %d column %d"):format(row, col + 1)
        equal((actual[row - 1] or {})[col], expected, where)
        if q == highlights then
          equal(vim.fn.screenstring(row, col + 1), text:sub(i, i), where)
          local color = vim.fn.screenattr(row, col + 1)
          equal(colors[color] or role, role, "rendered " .. where)
          colors[color] = role
        end
        col = col + 1
      end
    end
  end
end

check_roles(highlights, {})
check_roles(query("highlights"), zed)

for _, path in ipairs({ "package.blood", "workspace.blood" }) do
  vim.cmd.edit(path)
  check_start()
  equal(ts.get_captures_at_pos(0, 0, 0)[1].capture, "constructor", path)
end
vim.cmd.edit("alias.🩸")
check_start()
for _, path in ipairs({ ".blood", ".🩸", "bad.BLOOD", "bad.🩸️", "bad.🩸.txt" }) do
  assert(vim.filetype.match({ filename = path }) ~= "blood", path)
end

local function check_capture(row, col, name)
  local captures = ts.get_captures_at_pos(0, row, col)
  local last = captures[#captures]
  equal(last and last.capture, name, ("edited capture at %d:%d"):format(row + 1, col + 1))
end

check_capture(0, 4, "comment.documentation")
check_capture(1, 3, "function")
api.nvim_buf_set_lines(0, 1, -1, false, { "fn incomplete(" })
assert(parse():has_error(), "incomplete declaration should be recovered")
api.nvim_buf_set_lines(0, 1, -1, false, { 'fn read() { "📖" }' })
check_start()
check_capture(1, 13, "string")

-- Neovim 0.11.6 lost the third and later names with an adjacent sibling
-- query. A comment between the dot and the name must not hide it either.
api.nvim_buf_set_lines(0, 1, -1, false, {
  "fn read() {",
  "  std.sys.Clock.Fixed",
  "  a.// between segments",
  "  b.c",
  "}",
})
check_start()
check_capture(2, 2, "variable")
check_capture(2, 6, "property")
check_capture(2, 10, "property")
check_capture(2, 16, "property")
check_capture(3, 2, "variable")
check_capture(4, 2, "property")
check_capture(4, 4, "property")

-- The actual installed native parser must not color a malformed numeric
-- word as a valid numeric prefix. An edit repairing it should immediately
-- restore both its capture and the error-free syntax tree.
api.nvim_buf_set_lines(0, 1, -1, false, { "fn read() { 0b102 }", "fn next() { 42 }" })
assert(parse():has_error(), "invalid numeric word should report recovery")
for col = 12, 16 do
  for _, capture in ipairs(ts.get_captures_at_pos(0, 1, col)) do
    assert(capture.capture ~= "number", "invalid numeric fragment highlighted")
  end
end
check_capture(2, 12, "number")
api.nvim_buf_set_text(0, 1, 12, 1, 17, { "0b10" })
check_start()
check_capture(1, 12, "number")

vim.bo.filetype = "text"
assert(not ts.highlighter.active[api.nvim_get_current_buf()], "highlighter survived filetype change")
vim.bo.filetype = "blood"
check_start()
vim.cmd("edit! plain.txt")
assert(vim.bo.filetype ~= "blood", "unrelated file selected")
assert(vim.bo.commentstring ~= "// %s", "comment settings leaked")
vim.fn.writefile({ "ok" }, "passed")
