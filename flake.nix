{
  description = "Blood syntax highlighting for terminals, the web and native editors";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    home-manager = {
      url = "github:nix-community/home-manager";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    {
      self,
      nixpkgs,
      home-manager,
    }:
    let
      inherit (nixpkgs) lib;
      eachSystem =
        f:
        lib.genAttrs [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ] (
          system: f nixpkgs.legacyPackages.${system}
        );
      modules = file: {
        default = file;
        blood-syntax-highlighter = file;
      };
    in
    {
      overlays.default = final: _: {
        blood-syntax-highlighter = final.callPackage ./nix/package.nix { };
      };

      packages = eachSystem (
        pkgs:
        let
          package = pkgs.callPackage ./nix/package.nix { };
        in
        {
          default = package;
          blood-syntax-highlighter = package;
          inherit (package)
            neovim-plugin
            vsix
            vscode-extension
            web
            zed
            ;
        }
      );

      apps = eachSystem (
        pkgs:
        let
          package = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
          app = {
            type = "app";
            program = lib.getExe package;
            inherit (package) meta;
          };
        in
        {
          default = app;
          blood-highlight = app;
        }
      );

      nixosModules = modules ./nix/nixos.nix;
      homeModules = modules ./nix/home-manager.nix;
      homeManagerModules = self.homeModules;

      devShells = eachSystem (pkgs: {
        default = pkgs.mkShell {
          packages = with pkgs; [
            nodejs_24
            gitMinimal
            unzip
            python312
            uv
            neovim
            tree-sitter
            prefetch-npm-deps
            nixfmt
          ];
          # The pinned z3-solver wheel dlopens libstdc++ on Linux.
          shellHook = lib.optionalString pkgs.stdenv.hostPlatform.isLinux ''
            export LD_LIBRARY_PATH="${
              lib.makeLibraryPath [ pkgs.stdenv.cc.cc ]
            }''${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
          '';
        };
      });
      formatter = eachSystem (pkgs: pkgs.nixfmt);
      checks = eachSystem (
        pkgs:
        import ./nix/checks.nix {
          inherit
            self
            nixpkgs
            home-manager
            pkgs
            ;
        }
      );
    };
}
