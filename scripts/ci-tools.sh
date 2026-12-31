#!/usr/bin/env bash
set -euo pipefail

# Keep downloads and PATH changes local to the runner. Release digests can be
# checked with the GitHub releases API at each tag before upgrading.
tools=$(mktemp -d "${RUNNER_TEMP:?}/blood-tools.XXXXXXXX")
cd "$tools"
fetch() {
  curl --fail --silent --show-error --location --retry 3 --retry-all-errors --output "$1" "$2"
  printf '%s  %s\n' "$3" "$1" | shasum -a 256 --check -
}
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)
    tree=linux-x64
    tree_sha=8dac3c89bb632eece700ea7a261ad963b251f2228c4aef3b58458ebea8dbe4eb
    wasi=x86_64-linux
    wasi_sha=87d1d1a2879d139cdc624b968efad3d4a97b8078cdff95e63ac88ecafd1a0171
    vim=linux-x86_64
    vim_sha=2fc90b962327f73a78afbfb8203fd19db8db9cdf4ee5e2bef84704339add89cc
    ;;
  Darwin-arm64)
    tree=macos-arm64
    tree_sha=0bb646b2a29007233bd44855f00d0b8e238084d5b442f097d841b476318c2c90
    wasi=arm64-macos
    wasi_sha=e11552913e3f99e834d7fe7da1bd081abaf764759ed76b6097a34c63fc83665e
    vim=macos-arm64
    vim_sha=d5ee93b67630d5a87f3d336d0f7e8b2fe6973aa653d3cc93b82b820e6538c1dd
    ;;
  Darwin-x86_64)
    tree=macos-x64
    tree_sha=0da547d2622ba1583e4c748bb44db5b79af56462da41acf377b9fdc2eb2cd49f
    wasi=x86_64-macos
    wasi_sha=d0de2fd3ea5c57060efa87e4356c164bec3689972f2386f0c9a89c58e10cec8d
    vim=macos-x86_64
    vim_sha=6e665bb0a711cf974050e0f7183dbb696b1e7425814eb87df7cb094a49054a06
    ;;
  *) echo "Unsupported CI runner" >&2; exit 1 ;;
esac
fetch tree-sitter.gz \
  "https://github.com/tree-sitter/tree-sitter/releases/download/v0.26.11/tree-sitter-$tree.gz" "$tree_sha"
fetch wasi-sdk.tar.gz \
  "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-29/wasi-sdk-29.0-$wasi.tar.gz" "$wasi_sha"
fetch nvim.tar.gz \
  "https://github.com/neovim/neovim/releases/download/v0.11.6/nvim-$vim.tar.gz" "$vim_sha"
gzip -dc tree-sitter.gz > tree-sitter
chmod +x tree-sitter
mkdir -p wasi-sdk nvim
tar -xzf wasi-sdk.tar.gz --strip-components=1 -C wasi-sdk
tar -xzf nvim.tar.gz --strip-components=1 -C nvim
printf '%s\n%s/nvim/bin\n' "$tools" "$tools" >> "${GITHUB_PATH:?}"
printf 'TREE_SITTER_WASI_SDK_PATH=%s/wasi-sdk\n' "$tools" >> "${GITHUB_ENV:?}"
