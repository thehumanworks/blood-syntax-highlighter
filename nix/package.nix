{
  lib,
  stdenvNoCC,
  nodejs_24,
  buildNpmPackage,
  makeWrapper,
  gitMinimal,
  unzip,
  tree-sitter,
  vimUtils,
  vscode-utils,
}:
let
  manifest = lib.importJSON ../package.json;
  extension = lib.importJSON ../editors/cursor/package.json;
  inherit (manifest) version;
  pname = extension.name;
  meta = {
    description = manifest.description;
    homepage = "https://github.com/thehumanworks/blood-syntax-highlighter";
    platforms = [
      "x86_64-linux"
      "aarch64-linux"
      "aarch64-darwin"
    ];
  };

  # Also keep local npm installs and generated files out of non-flake builds.
  source =
    paths:
    lib.fileset.toSource {
      root = ../.;
      fileset = lib.fileset.unions (
        [
          ../LICENSE
          ../THIRD_PARTY_NOTICES.md
        ]
        ++ paths
      );
    };

  npm = {
    inherit version meta;
    nodejs = nodejs_24;
    npmDepsHash = "sha256-Yl4Ila4JpWjoOjgw+CjO8ZXMfQzO7QZC6z93mbuj07M=";
    npmRebuildFlags = [ "--ignore-scripts" ];
    src = source [
      ../package.json
      ../package-lock.json
      ../tsconfig.json
      ../grammar.js
      ../tree-sitter.json
      ../tree-sitter-blood.wasm
      ../wasm-lock.json
      ../src
      (lib.fileset.difference ../lib (lib.fileset.maybeMissing ../lib/generated.ts))
      ../queries
      ../scripts
      ../editors
      ../examples
      ../spec
      ../tests
      ../test/highlight
    ];
  };

  # Reuse the browser distribution for the CLI. Keep the static files portable.
  web = buildNpmPackage (
    npm
    // {
      pname = "${pname}-web";
      nativeCheckInputs = [ tree-sitter ];
      doCheck = true;
      checkPhase = ''
        runHook preCheck
        npm run check:sync
        node --test --test-concurrency=1 tests/*.test.mjs tests/*/*.test.mjs
        runHook postCheck
      '';
      installPhase = ''
        runHook preInstall
        cp -r dist "$out"
        runHook postInstall
      '';
      dontPatchShebangs = true;
    }
  );

  vsix = buildNpmPackage (
    npm
    // {
      name = "${pname}-${version}.vsix";
      npmDeps = web.npmDeps;
      nativeCheckInputs = [ unzip ];
      buildPhase = ''
        runHook preBuild
        node scripts/cursor.mjs package
        runHook postBuild
      '';
      doCheck = true;
      checkPhase = ''
        runHook preCheck
        node scripts/cursor.mjs smoke
        runHook postCheck
      '';
      installPhase = ''
        runHook preInstall
        cp artifacts/*.vsix "$out"
        runHook postInstall
      '';
    }
  );

  vscode-extension = vscode-utils.buildVscodeExtension {
    inherit version meta pname;
    vscodeExtPublisher = extension.publisher;
    vscodeExtName = extension.name;
    vscodeExtUniqueId = "${extension.publisher}.${extension.name}";
    src = vsix;
  };

  # The native targets use only Node builtins and the checked-in C sources.
  native = target: {
    inherit version meta;
    pname = "${pname}-${target}";
    src = source [
      ../scripts/native.mjs
      ../src
      (../editors + "/${target}")
    ];
    nativeBuildInputs = [ nodejs_24 ] ++ lib.optional (target == "zed") gitMinimal;
    buildPhase = ''
      runHook preBuild
      node scripts/native.mjs ${target}
      runHook postBuild
    '';
    installPhase = ''
      runHook preInstall
      cp -r dist/${target} "$out"
      runHook postInstall
    '';
  };
in
stdenvNoCC.mkDerivation {
  inherit pname version;
  dontUnpack = true;
  nativeBuildInputs = [ makeWrapper ];
  installPhase = ''
    runHook preInstall
    makeWrapper ${lib.getExe nodejs_24} "$out/bin/blood-highlight" --add-flags ${web}/js/cli.js
    runHook postInstall
  '';
  passthru = {
    inherit web vsix vscode-extension;
    neovim-plugin = vimUtils.buildVimPlugin (native "nvim");
    zed = stdenvNoCC.mkDerivation (native "zed");
  };
  meta = meta // {
    mainProgram = "blood-highlight";
  };
}
