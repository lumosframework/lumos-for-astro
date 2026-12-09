import lumos from "./eslint.lumos.mjs";
import stackiAudits from "./eslint.stacki.mjs";

// Project overrides live here: Stacki rewrites eslint.stacki.json and eslint.stacki.mjs.
export default [
  ...stackiAudits,
  // Command-line scripts, which print to the console on purpose.
  { ignores: [".agents/**", ".github/**", "packages/**"] },
  // Lumos's own rules stay here: Stacki would look for them in an npm package.
  {
    files: ["**/*.astro"],
    plugins: { lumos },
    rules: {
      "lumos/style-global-or-inline": "warn",
      "lumos/global-style-layer": "warn",
    },
  },
  // A site's own files. The library passes its own classes between components.
  {
    files: [
      "src/pages/**/*.astro",
      "src/layouts/**/*.astro",
      "src/components/{content,section}/**/*.astro",
    ],
    rules: { "lumos/utility-classes-on-components": "warn" },
  },
  {
    rules: {
      // Components warn in development about props that output nothing.
      "no-console": ["warn", { allow: ["warn", "error"] }],
      // Components render their own slot content and JSON-LD with set:html.
      "astro/no-set-html-directive": "off",
      // Marquee and blink are not used in this project.
      "astro/jsx-a11y/no-distracting-elements": "off",
      // A scrollable group needs keyboard focus.
      "astro/jsx-a11y/no-noninteractive-tabindex": [
        "warn",
        { roles: ["tabpanel", "group"] },
      ],
    },
  },
];
