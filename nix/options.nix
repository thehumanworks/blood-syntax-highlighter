{ lib, pkgs }:
{
  enable = lib.mkEnableOption "the blood-highlight command";
  package = lib.mkOption {
    type = lib.types.package;
    default = pkgs.blood-syntax-highlighter or (pkgs.callPackage ./package.nix { });
    defaultText = lib.literalExpression "pkgs.blood-syntax-highlighter or (pkgs.callPackage ./package.nix { })";
    description = "Package providing blood-highlight.";
  };
}
