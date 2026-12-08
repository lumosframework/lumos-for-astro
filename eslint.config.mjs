import stackiAudits from "./eslint.stacki.mjs";

// Project overrides live here: Stacki rewrites eslint.stacki.json and eslint.stacki.mjs.
export default [
  ...stackiAudits,
  // Command-line scripts, which print to the console on purpose.
  { ignores: [".agents/**", ".github/**", "packages/**"] },
  {
    rules: {
      // Components warn in development about props that output nothing.
      "no-console": ["warn", { allow: ["warn", "error"] }],
      // Components render their own slot content and JSON-LD with set:html.
      "astro/no-set-html-directive": "off",
      // A scrollable group needs keyboard focus.
      "astro/jsx-a11y/no-noninteractive-tabindex": [
        "warn",
        { roles: ["tabpanel", "group"] },
      ],
    },
  },
];
