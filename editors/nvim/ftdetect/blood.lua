local function source(path)
  -- A file named just ".blood" or ".🩸" has no source stem.
  if path:match("[^/\\]%.[^./\\]+$") then
    return "blood"
  end
end

vim.filetype.add({ extension = { blood = source, ["🩸"] = source } })
