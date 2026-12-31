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
  options.programs.blood-syntax-highlighter = import ./options.nix { inherit lib pkgs; };
  config = lib.mkIf cfg.enable {
    environment.systemPackages = [ cfg.package ];
  };
}
