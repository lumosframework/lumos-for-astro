// Lumos's own Stylelint rules.
// - rem-instead-of-px: write lengths in rem. Only 0px, 1px and -1px pass. It
//   reads at-rule preludes too, since no built-in rule sees `px` inside
//   `@container`.
// - border-width-variable: a border width comes from a variable, 1px included.
// - theme-color-not-swatch: styles use theme colors. Only variables declared in
//   `:root` or a theme block may read a swatch.
// - no-hex-outside-swatches: hex belongs in a variable declared in `:root`, so
//   base.css needs no disable comments (Stacki would show them as headings).
import stylelint from "stylelint";

const { createPlugin, utils } = stylelint;

const REM = "lumos/rem-instead-of-px";
const BORDER = "lumos/border-width-variable";
const SWATCH = "lumos/theme-color-not-swatch";
const HEX = "lumos/no-hex-outside-swatches";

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

  root.walk((node) => {
    const text =
      node.type === "decl"
        ? node.value
        : node.type === "atrule"
          ? node.params
          : "";
    const covered = borderRuleOn ? literalWidths(node).flatMap(pixels) : [];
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
const themeSelector =
  /^(?:(?:&|:root|html|\.theme-[\w-]+|\[data-theme[^\]]*\])\s*[>+~]?\s*)+$/i;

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

remRule.ruleName = REM;
remRule.messages = remMessages;
borderRule.ruleName = BORDER;
borderRule.messages = borderMessages;
swatchRule.ruleName = SWATCH;
swatchRule.messages = swatchMessages;
hexRule.ruleName = HEX;
hexRule.messages = hexMessages;

export default [
  createPlugin(REM, remRule),
  createPlugin(BORDER, borderRule),
  createPlugin(SWATCH, swatchRule),
  createPlugin(HEX, hexRule),
];
