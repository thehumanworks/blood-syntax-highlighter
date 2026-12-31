{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.programs.blood-syntax-highlighter;
in
{
  options.programs.blood-syntax-highlighter = import ./options.nix { inherit lib pkgs; } // {
    enableNeovim = lib.mkEnableOption "the bundled Blood plugin in an existing Home Manager Neovim configuration";
  };

  config = lib.mkIf cfg.enable {
    home.packages = [ cfg.package ];
    assertions = [
      {
        assertion = !cfg.enableNeovim || config.programs.neovim.enable;
        message = "programs.blood-syntax-highlighter.enableNeovim requires programs.neovim.enable.";
      }
    ];
    programs.neovim.plugins = lib.mkIf cfg.enableNeovim [
      (cfg.package.neovim-plugin or (pkgs.callPackage ./package.nix { }).neovim-plugin)
    ];
  };
}
