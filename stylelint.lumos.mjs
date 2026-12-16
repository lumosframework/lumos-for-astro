// Lumos's own Stylelint rules.
// - rem-instead-of-px: write lengths in rem. Only 0px, 1px and -1px pass. It
//   reads at-rule preludes too, since no built-in rule sees `px` inside
//   `@container`.
// - border-width-variable: a border width comes from a variable, 1px included.
// - theme-color-not-swatch: styles use theme colors. Only variables declared in
//   `:root` or a theme block may read a swatch.
// - no-hex-outside-swatches: hex belongs in a variable declared in `:root`, so
//   base.css needs no disable comments (Stacki would show them as headings).
// - no-library-selectors: your own CSS never targets a library component.
// - grid-breakpoints: `@media` widths are the ones Grid declares.
// - font-from-variable: font family and weight come from variables.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import stylelint from "stylelint";

// Stylelint's own selector parser, found from where Stylelint is installed.
const selectorParser = createRequire(import.meta.resolve("stylelint"))(
  "postcss-selector-parser",
);

const { createPlugin, utils } = stylelint;

const REM = "lumos/rem-instead-of-px";
const BORDER = "lumos/border-width-variable";
const SWATCH = "lumos/theme-color-not-swatch";
const HEX = "lumos/no-hex-outside-swatches";
const LIBRARY = "lumos/no-library-selectors";
const BREAKPOINT = "lumos/grid-breakpoints";
const FONT = "lumos/font-from-variable";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

// The components Lumos ships. Any other file in `src/components`, `src/pages`
// or `src/layouts` is your own.
const libraryFiles = new Set(
  `Button form/Choice form/Fieldset form/Form form/Input form/Range form/Select
  form/Textarea global/Footer global/Nav global/NavLink global/SkipLink
  interactive/Accordion interactive/AccordionItem interactive/Dropdown
  interactive/Marquee interactive/Modal interactive/Slider interactive/TabLink
  interactive/Tabs item/Card media/Icon media/Img media/Overlay media/Video
  typography/Eyebrow typography/Heading typography/Paragraph
  typography/RichText utility/BaseHead utility/FormattedDate
  wrapper/ButtonWrapper wrapper/ContentWrapper wrapper/Grid wrapper/Section`
    .split(/\s+/)
    .map((name) => `src/components/${name}.astro`),
);

const isOwnFile = (root) => {
  const file = root.source?.input?.file;
  if (!file) return false;
  const relative = path.relative(projectRoot, file).split(path.sep).join("/");
  return (
    /^src\/(components|pages|layouts)\//.test(relative) &&
    !libraryFiles.has(relative)
  );
};

const read = (file) => {
  try {
    return readFileSync(path.join(projectRoot, file), "utf8");
  } catch {
    return "";
  }
};

const classNames = (css) =>
  Array.from(
    css.replace(ignored, " ").matchAll(/\.([a-z_][\w-]*)/gi),
    (match) => match[1],
  );

// Read once per linted file, so an edit to the library is picked up.
const cache = new WeakMap();
const projectClasses = (result) => {
  if (cache.has(result.stylelint)) return cache.get(result.stylelint);

  let styles = [];
  try {
    styles = readdirSync(path.join(projectRoot, "src/styles"));
  } catch {
    // No global stylesheets, so no global classes.
  }
  const global = new Map(
    styles
      .filter((name) => name.endsWith(".css"))
      .map((name) => [name, classNames(read(`src/styles/${name}`))]),
  );

  // Utilities and pattern classes are for you to use.
  const shared = new Set([
    ...(global.get("utilities.css") ?? []),
    ...(global.get("base.css") ?? []),
    "margin-trim",
  ]);

  // A library class is one a library component puts on its markup, or a
  // `family_part` its styles name.
  const library = new Set();
  for (const file of libraryFiles) {
    const source = read(file);
    // Repeat until nothing is left to remove, so a nested `<style` can't survive.
    let markup = source;
    for (let before = ""; before !== markup;) {
      before = markup;
      markup = markup.replace(/<style[\s\S]*?<\/style>/g, "");
    }
    const written = markup.matchAll(
      /(?:\bclass="|class:list=\{\[\s*"|const classes = \[\s*")([^"{}]*)"/g,
    );
    for (const [, value] of written) {
      for (const name of value.split(/\s+/)) library.add(name);
    }
    for (const [, css] of source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
      for (const name of classNames(css)) {
        if (name.includes("_")) library.add(name);
      }
    }
  }
  for (const name of [...library]) {
    if (!name || shared.has(name) || /^(text-style|theme)-/.test(name)) {
      library.delete(name);
    }
  }

  const found = { library };
  cache.set(result.stylelint, found);
  return found;
};

// Text that only looks like a length: comments, strings and unquoted URLs.
const ignored =
  /\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^)]*\)/gi;
// A px length that is not part of a longer name, such as `--space-4px`.
const length = /(?<![\w.#\\-])[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?px(?![\w-])/gi;

const pixels = (text) =>
  (text.replace(ignored, " ").match(length) ?? []).filter(
    (found) => ![0, 1].includes(Math.abs(parseFloat(found))),
  );

// `border`, its sides and their `-width` longhands. Not radius, color or style.
const borderProperty =
  /^border(-(top|right|bottom|left|(block|inline)(-(start|end))?))?(-width)?$/i;

// The space-separated parts of a value, keeping each function whole.
const parts = (value) => {
  const found = [""];
  let depth = 0;
  for (const character of value.replace(ignored, " ")) {
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (depth === 0 && /\s/.test(character)) found.push("");
    else found[found.length - 1] += character;
  }
  return found.filter(Boolean);
};

// A width written out: a non-zero number, a width keyword, or math with no
// variable in it. Colors, styles, `var()` and `inherit` are none of these.
const isLiteralWidth = (part) => {
  if (/^(thin|medium|thick)$/i.test(part)) return true;
  if (/^(calc|min|max|clamp)\(/i.test(part)) return !/var\(/i.test(part);
  const number = /^[-+]?(\d*\.)?\d+(e[-+]?\d+)?([a-z]+|%)?$/i.test(part);
  return number && parseFloat(part) !== 0;
};

const literalWidths = (node) =>
  node.type === "decl" && borderProperty.test(node.prop)
    ? parts(node.value).filter(isLiteralWidth)
    : [];

const list = (found) => [...new Set(found)].join(", ");

const remMessages = utils.ruleMessages(REM, {
  rejected: (found) =>
    `Use rem instead of ${found} (only 0px and 1px are fine)`,
});

const remRule = (enabled) => (root, result) => {
  if (!enabled) return;

  // A border width is left to the border rule, so it is only reported once.
  const borderRuleOn = Boolean(result.stylelint.config?.rules?.[BORDER]?.[0]);
  // So is a media query width that is not a breakpoint.
  const breakpoints = result.stylelint.config?.rules?.[BREAKPOINT]?.[0]
    ? gridBreakpoints()
    : new Set();

  root.walk((node) => {
    const text =
      node.type === "decl"
        ? node.value
        : node.type === "atrule"
          ? node.params
          : "";
    const covered = [
      ...(borderRuleOn ? literalWidths(node).flatMap(pixels) : []),
      ...offBreakpoints(node, breakpoints).flatMap(pixels),
    ];
    const found = pixels(text).filter((value) => !covered.includes(value));
    if (found.length === 0) return;

    utils.report({
      ruleName: REM,
      result,
      node,
      message: remMessages.rejected(list(found)),
    });
  });
};

const borderMessages = utils.ruleMessages(BORDER, {
  rejected: (found) =>
    `Use a variable for the border width instead of ${found}, such as var(--border-width)`,
});

const borderRule = (enabled) => (root, result) => {
  if (!enabled) return;

  root.walkDecls((node) => {
    const found = literalWidths(node);
    if (found.length === 0) return;

    utils.report({
      ruleName: BORDER,
      result,
      node,
      message: borderMessages.rejected(list(found)),
    });
  });
};

// A swatch: any variable in the `--light-*`, `--dark-*` or `--brand-*` families.
const swatch = /var\(\s*(--(?:light|dark|brand)(?:-[\w-]+)?)(?![\w-])/g;

// `:root`, `.theme-*` and `[data-theme]`, alone or combined, with nothing else.
// Scanned by hand rather than with one regex: repeating a group around
// optional whitespace backtracks exponentially on hostile input.
const themeAtom = /&|:root|html|\.theme-[\w-]+/iy;
const themeBracket = /\[data-theme/iy;
const themeSpace = /\s*/y;
const themeSelector = {
  test: (selector) => {
    const skipSpace = (at) => {
      themeSpace.lastIndex = at;
      themeSpace.exec(selector);
      return themeSpace.lastIndex;
    };
    let at = 0;
    for (;;) {
      themeAtom.lastIndex = at;
      themeBracket.lastIndex = at;
      if (themeAtom.test(selector)) {
        at = themeAtom.lastIndex;
      } else if (themeBracket.test(selector)) {
        const close = selector.indexOf("]", themeBracket.lastIndex);
        if (close === -1) return false;
        at = close + 1;
      } else {
        return false;
      }
      at = skipSpace(at);
      if (">+~".includes(selector[at] ?? "x")) at = skipSpace(at + 1);
      if (at === selector.length) return true;
    }
  },
};

const inThemeBlock = (node) => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type !== "rule") continue;
    const selectors = parent.selectors.map((selector) => selector.trim());
    if (!selectors.every((selector) => themeSelector.test(selector))) {
      return false;
    }
    // `&` is whatever the rule around it matches, so that has to be one too.
    if (!selectors.some((selector) => selector.includes("&"))) return true;
  }
  return false;
};

// A swatch or theme variable being defined. `--_private` variables are not:
// they would be a way around the rule.
const definesToken = (node) =>
  node.prop.startsWith("--") &&
  !node.prop.startsWith("--_") &&
  inThemeBlock(node);

const swatchMessages = utils.ruleMessages(SWATCH, {
  rejected: (found) => `Use a theme color, not a swatch (${found})`,
});

const swatchRule = (enabled) => (root, result) => {
  if (!enabled) return;

  root.walkDecls((node) => {
    const value = node.value.replace(ignored, " ");
    const found = Array.from(value.matchAll(swatch), (match) => match[1]);
    if (found.length === 0 || definesToken(node)) return;

    utils.report({
      ruleName: SWATCH,
      result,
      node,
      message: swatchMessages.rejected(list(found)),
    });
  });
};

const hex = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])/gi;

// A variable declared in plain `:root`, where the swatches live. Theme blocks
// list other selectors too, so their variables read a swatch instead.
const definesSwatch = (node) =>
  node.prop.startsWith("--") &&
  !node.prop.startsWith("--_") &&
  node.parent.type === "rule" &&
  node.parent.selector.trim() === ":root";

const hexMessages = utils.ruleMessages(HEX, {
  rejected: (found) => `Use a color variable instead of ${found}`,
});

const hexRule = (enabled) => (root, result) => {
  if (!enabled) return;

  root.walkDecls((node) => {
    const found = node.value.replace(ignored, " ").match(hex);
    if (!found || definesSwatch(node)) return;

    utils.report({
      ruleName: HEX,
      result,
      node,
      message: hexMessages.rejected(list(found)),
    });
  });
};

// Every class in your own CSS.
const selectorClasses = (selector) => {
  const found = [];
  const visit = (node) => {
    node.walkClasses((part) => found.push({ name: part.value }));
  };
  try {
    selectorParser()
      .astSync(selector)
      .each((node) => visit(node));
  } catch {
    // A selector the parser cannot read is left to Stylelint's syntax checks.
  }
  return found;
};

const walkSelectors = (root, report) =>
  root.walkRules((node) => {
    if (/keyframes$/i.test(node.parent.name ?? "")) return;
    report(node);
  });

const libraryMessages = utils.ruleMessages(LIBRARY, {
  rejected: (found) =>
    `Restyling a Lumos component from your own CSS (${found}). Use a variant or a utility class, or style plain HTML with your own class`,
});

const libraryRule = (enabled) => (root, result) => {
  if (!enabled || !isOwnFile(root)) return;
  const { library } = projectClasses(result);

  walkSelectors(root, (node) => {
    const found = selectorClasses(node.selector)
      .filter(({ name }) => library.has(name))
      .map(({ name }) => `.${name}`);
    if (found.length === 0) return;

    utils.report({
      ruleName: LIBRARY,
      result,
      node,
      message: libraryMessages.rejected(list(found)),
    });
  });
};

// Widths in rem, so `48em` and `768px` match a `48rem` breakpoint.
const inRem = (value) =>
  parseFloat(value) / (value.toLowerCase().endsWith("px") ? 16 : 1);

// The widths a `@media` prelude tests, as written.
const mediaWidths = (params) =>
  (params.match(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g) ?? [])
    .filter((condition) =>
      /(?<![\w-])((min|max)-)?width(?![\w-])/i.test(condition),
    )
    .flatMap(
      (condition) =>
        condition.match(/(?<![\w.-])(\d*\.)?\d+(rem|em|px)/gi) ?? [],
    )
    // The 1px in `calc(48rem - 1px)` is not a breakpoint.
    .filter((value) => !/^(0*\.)?[01]px$/i.test(value));

// Grid is the one place the breakpoints are declared.
const gridBreakpoints = () =>
  new Set(
    Array.from(
      read("src/components/wrapper/Grid.astro").matchAll(/@media([^{]+)\{/g),
      (match) => mediaWidths(match[1]),
    )
      .flat()
      .map(inRem),
  );

const offBreakpoints = (node, breakpoints) =>
  node.type === "atrule" &&
  node.name.toLowerCase() === "media" &&
  breakpoints.size > 0
    ? mediaWidths(node.params).filter((value) => !breakpoints.has(inRem(value)))
    : [];

const breakpointMessages = utils.ruleMessages(BREAKPOINT, {
  rejected: (found, allowed) =>
    `Unusual screen-size breakpoint (${found}). Use one of Grid's: ${allowed}`,
});

const breakpointRule = (enabled) => (root, result) => {
  if (!enabled) return;
  const breakpoints = gridBreakpoints();
  const allowed = [...breakpoints]
    .sort((a, b) => a - b)
    .map((value) => `${value}rem`)
    .join(", ");

  root.walkAtRules((node) => {
    const found = offBreakpoints(node, breakpoints);
    if (found.length === 0) return;

    utils.report({
      ruleName: BREAKPOINT,
      result,
      node,
      message: breakpointMessages.rejected(list(found), allowed),
    });
  });
};

const globalKeyword = /^(inherit|initial|unset|revert|revert-layer)$/i;

const isTypedFont = (property, value) => {
  const text = value.replace(/\s*!important$/i, "").trim();
  if (globalKeyword.test(text)) return false;
  if (property === "font-family") return !/^var\(/i.test(text);
  if (property === "font-weight") return !/var\(/i.test(text);
  // The `font` shorthand ends in the family, and may carry a weight.
  let depth = 0;
  let end = 0;
  for (; end < text.length; end += 1) {
    if (text[end] === "(") depth += 1;
    if (text[end] === ")") depth -= 1;
    if (text[end] === "," && depth === 0) break;
  }
  const written = parts(text.slice(0, end));
  return (
    !/^var\(/i.test(written.at(-1) ?? "") ||
    written.some((part) => /^(bold|bolder|lighter|\d{1,4})$/i.test(part))
  );
};

const fontMessages = utils.ruleMessages(FONT, {
  rejected: (property, found) =>
    `Font or weight typed by hand (${property}: ${found}). Use a variable, such as ${
      property === "font-weight"
        ? "var(--primary-bold)"
        : "var(--primary-family)"
    }, or a text-style class`,
});

const fontRule = (enabled) => (root, result) => {
  if (!enabled) return;

  root.walkDecls(/^font(-family|-weight)?$/i, (node) => {
    // `@font-face` is where a font gets its name and weight.
    if (node.parent.name?.toLowerCase() === "font-face") return;
    const property = node.prop.toLowerCase();
    if (!isTypedFont(property, node.value)) return;

    utils.report({
      ruleName: FONT,
      result,
      node,
      message: fontMessages.rejected(property, node.value),
    });
  });
};

remRule.ruleName = REM;
remRule.messages = remMessages;
borderRule.ruleName = BORDER;
borderRule.messages = borderMessages;
swatchRule.ruleName = SWATCH;
swatchRule.messages = swatchMessages;
hexRule.ruleName = HEX;
hexRule.messages = hexMessages;
libraryRule.ruleName = LIBRARY;
libraryRule.messages = libraryMessages;
breakpointRule.ruleName = BREAKPOINT;
breakpointRule.messages = breakpointMessages;
fontRule.ruleName = FONT;
fontRule.messages = fontMessages;

export default [
  createPlugin(REM, remRule),
  createPlugin(BORDER, borderRule),
  createPlugin(SWATCH, swatchRule),
  createPlugin(HEX, hexRule),
  createPlugin(LIBRARY, libraryRule),
  createPlugin(BREAKPOINT, breakpointRule),
  createPlugin(FONT, fontRule),
];
