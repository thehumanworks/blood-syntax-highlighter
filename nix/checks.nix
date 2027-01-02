{
  self,
  nixpkgs,
  home-manager,
  pkgs,
}:
let
  inherit (pkgs) lib;
  inherit (pkgs.stdenv.hostPlatform) system isLinux isDarwin;
  package = self.packages.${system}.default;
  override = pkgs.writeShellScriptBin "blood-highlight" "echo custom";

  homeConfiguration =
    module:
    home-manager.lib.homeManagerConfiguration {
      inherit pkgs;
      modules = [
        self.homeModules.default
        self.homeManagerModules.blood-syntax-highlighter
        {
          home.username = "tester";
          home.homeDirectory = if isDarwin then "/Users/tester" else "/home/tester";
          home.stateVersion = "26.05";
        }
        module
      ];
    };
  home = settings: (homeConfiguration { programs = settings; }).config;

  nixos =
    settings:
    (nixpkgs.lib.nixosSystem {
      modules = [
        self.nixosModules.default
        self.nixosModules.blood-syntax-highlighter
        {
          nixpkgs.hostPlatform = system;
          system.stateVersion = "26.05";
          programs = settings;
        }
      ];
    }).config;

  # Exercise the actual module package lists, including the no-op default.
  verify =
    evaluate: packages:
    let
      disabled = packages (evaluate { });
      enabled = packages (evaluate {
        blood-syntax-highlighter.enable = true;
      });
      custom = packages (evaluate {
        blood-syntax-highlighter = {
          enable = true;
          package = override;
        };
      });
    in
    assert !(builtins.elem package disabled);
    assert builtins.elem package enabled;
    assert builtins.elem override custom;
    assert !(builtins.elem package custom);
    true;

  checkNeovim =
    name: cfg: setup:
    pkgs.runCommand "blood-${name}-neovim" { } ''
      export HOME="$TMPDIR/home"
      mkdir -p "$HOME"
      ${setup}
      echo 'fn answer() -> i64 { 42 }' > answer.blood
      cat > check.lua <<'LUA'
      assert(vim.bo.filetype == "blood")
      assert(vim.treesitter.highlighter.active[vim.api.nvim_get_current_buf()])
      assert(not vim.treesitter.get_parser(0):parse()[1]:root():has_error())
      assert(vim.api.nvim_get_hl(0, { name = "@keyword.blood" }).fg == 0xdc1f3a)
      vim.fn.writefile({"passed"}, "passed")
      LUA
      ${cfg.programs.neovim.finalPackage}/bin/nvim --headless -n -i NONE \
        --cmd 'set background=dark' answer.blood -c 'luafile check.lua' -c 'qa!'
      mv passed "$out"
    '';
in
{
  formatting = pkgs.runCommand "blood-nix-format" { } ''
    ${lib.getExe pkgs.nixfmt} --check ${../flake.nix} ${../default.nix} ${./.}/*.nix
    touch "$out"
  '';

  home-manager =
    assert verify home (cfg: cfg.home.packages);
    let
      cfg = home {
        neovim.enable = true;
        blood-syntax-highlighter = {
          enable = true;
          enableNeovim = true;
        };
      };
    in
    checkNeovim "home-manager" cfg ''
      mkdir -p "$HOME/.local/share/nvim/site/pack"
      ln -s ${cfg.xdg.dataFile."nvim/site/pack/hm".source} "$HOME/.local/share/nvim/site/pack/hm"
    '';

  # Test the documented Home Manager paths without installing GUI editors.
  editor-files =
    let
      editor = {
        enable = true;
        package = null;
        profiles.default.extensions = [ package.vscode-extension ];
      };
      profile = homeConfiguration {
        programs.cursor = editor;
        programs.vscode = editor;
        xdg.configFile."zed/themes/blood-dark.json".source =
          "${package.zed}/blood-dark/themes/blood-dark.json";
      };
      id = package.vscode-extension.vscodeExtUniqueId;
    in
    pkgs.runCommand "blood-editor-files" { } ''
      files=${profile.activationPackage}/home-files
      for editor in .cursor .vscode; do
        ext="$files/$editor/extensions/${id}"
        test -s "$ext/package.json"
        diff -r "${package.vscode-extension}/share/vscode/extensions/${id}" "$ext"
        echo "PASS $editor/extensions/${id}"
      done
      cmp "${package.zed}/blood-dark/themes/blood-dark.json" "$files/.config/zed/themes/blood-dark.json"
      echo "PASS .config/zed/themes/blood-dark.json"
      touch "$out"
    '';

  installed =
    assert (pkgs.extend self.overlays.default).blood-syntax-highlighter == package;
    pkgs.runCommand "blood-highlighter-installed"
      {
        nativeBuildInputs = [
          pkgs.gitMinimal
          pkgs.nodejs_24
          pkgs.unzip
        ];
      }
      ''
        test "$(${lib.getExe package} --version)" = "${package.version}"
        ${lib.getExe package} --no-color ${../examples/points.blood} > plain
        cmp plain ${../examples/points.blood}
        echo "fn f() {}" | ${lib.getExe package} --color=always --palette=truecolor > color
        grep -F $'\033[38;2;220;31;58mfn' color
        ${lib.getExe package} --format=json ${../examples/points.blood} > highlight.json
        node -e 'const x = require("./highlight.json"); if (x.hasErrors || x.source !== require("node:fs").readFileSync("${../examples/points.blood}", "utf8") || x.tokens.map(t => x.source.slice(t.start, t.end)).join("") !== x.source) process.exit(1)'
        test -s ${package.web}/index.html
        test -s ${package.web}/worker.js
        grep -F '#dc1f3a' ${package.web}/js/theme.css

        unzip -q ${package.vsix}
        diff -r extension ${package.vscode-extension}/share/vscode/extensions/${package.vscode-extension.vscodeExtUniqueId}

        cp -R ${package.zed} 'zed copy'
        chmod -R u+w 'zed copy'
        cd 'zed copy'
        node prepare.mjs
        url=$(sed -n 's/^repository = "\(.*\)"$/\1/p' extension.toml | grep '^file:')
        rev=$(sed -n 's/^rev = "\(.*\)"$/\1/p' extension.toml)
        git init -q grammar
        git -C grammar fetch --depth=1 "$url" "$rev"
        git -C grammar show FETCH_HEAD:src/parser.c | cmp - ${../src/parser.c}
        cmp blood-dark/themes/blood-dark.json ${../editors/zed/blood-dark/themes/blood-dark.json}
        touch "$out"
      '';
}
// lib.optionalAttrs isLinux {
  nixos =
    assert verify nixos (cfg: cfg.environment.systemPackages);
    checkNeovim "nixos" (nixos {
      neovim.enable = true;
      neovim.configure.packages.blood.start = [ package.neovim-plugin ];
    }) "";
}
