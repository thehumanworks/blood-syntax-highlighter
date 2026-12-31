#!/usr/bin/env bash
set -euo pipefail

# Same x86_64 Linux CLI as zed-industries/extensions/.github/workflows/ci.yml.
# Its builder looks for <scratch-dir>/wasi-sdk/bin/clang before downloading.
tools=$(mktemp -d "${RUNNER_TEMP:?}/zed-tools.XXXXXXXX")
cd "$tools"
revision=9ee3c503a4bbbc6b4a0f8a789acca4871d773223

download_zed_tool() {
  curl --fail --silent --show-error --location --retry 3 --retry-all-errors --output "$1" "$2"
  printf '%s  %s\n' "$3" "$1" | sha256sum --check -
}

download_zed_tool zed-extension \
  "https://zed-extension-cli.nyc3.digitaloceanspaces.com/$revision/x86_64-unknown-linux-gnu/zed-extension" \
  a6fca5ef11ff23f0ef8b03bd2453270591c9fc6c03700c3c92017e5082ada757
chmod +x zed-extension
download_zed_tool wasi-sdk.tar.gz \
  https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-25/wasi-sdk-25.0-x86_64-linux.tar.gz \
  52640dde13599bf127a95499e61d6d640256119456d1af8897ab6725bcf3d89c
mkdir wasi-sdk
tar -xzf wasi-sdk.tar.gz --strip-components=1 -C wasi-sdk
printf 'ZED_EXTENSION_CLI=%s/zed-extension\nWASI_SDK_PATH=%s/wasi-sdk\n' "$tools" "$tools" >> "${GITHUB_ENV:?}"
