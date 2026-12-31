// Embeds can follow the OS or pin the palette on the .blood element.
// Keep the original --blood-comment and --blood-string customization hooks.
export function webTheme(colors, lightColors, roles) {
  const selectors = new Map()
  for (const [scope, role] of Object.entries(roles)) {
    let property = role
    if (scope.startsWith("comment")) property = "comment"
    if (scope === "string" || scope === "character") property = "string"
    if (!selectors.has(property)) selectors.set(property, [])
    selectors.get(property).push(".blood-" + scope.replaceAll(".", "-"))
  }
  const classes = [...selectors].map(
    ([property, names]) =>
      `${names.join(", ")} { color: var(--blood-${property}); ${property === "comment" ? "font-style: italic;" : ""} }`,
  )

  const light = `
    --blood-background: ${lightColors.background};
    --blood-variable: ${lightColors.variable};
    --blood-type: ${lightColors.type};
    --blood-function: ${lightColors.function};
    --blood-literal: ${lightColors.literal};
    --blood-contrast-keyword: #ac1429;
    --blood-contrast-punctuation: #46433e;
  `
  return `/* Generated from scripts/palette.mjs with npm run sync. */
.blood {
  --blood-background: ${colors.background};
  --blood-variable: ${colors.variable};
  --blood-keyword: ${colors.keyword};
  --blood-type: ${colors.type};
  --blood-function: ${colors.function};
  --blood-literal: ${colors.literal};
  --blood-punctuation: ${colors.punctuation};
  --blood-contrast-keyword: ${colors.warning};
  --blood-contrast-punctuation: ${colors.type};
  --blood-comment: var(--blood-punctuation);
  --blood-string: var(--blood-literal);
  color: var(--blood-variable);
  background-color: var(--blood-background);
  --blood-font: "OpenMono Kinky", "Open Mono", "IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  font-family: var(--blood-font);
  tab-size: 4;
}
.blood:where([data-theme="light"]) { ${light} }
@media (prefers-color-scheme: light) {
  .blood:where(:not([data-theme="dark"])) { ${light} }
}
@media (prefers-contrast: more) {
  .blood {
    --blood-keyword: var(--blood-contrast-keyword);
    --blood-punctuation: var(--blood-contrast-punctuation);
  }
}
.blood code { font-family: inherit; }
.blood::selection, .blood ::selection { background: ${colors.keyword}; color: #fff; }
.blood mark, .blood mark [class^="blood-"] {
  background: var(--blood-keyword);
  color: #090909;
  font-weight: 700;
}
@media (prefers-contrast: more) {
  .blood mark, .blood mark [class^="blood-"] { color: var(--blood-background); }
}
${classes.join("\n")}
`
}
