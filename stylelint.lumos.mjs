// Lumos's own Stylelint rules.
// - rem-instead-of-px: write lengths in rem. Only 0px, 1px and -1px pass. It
//   reads at-rule preludes too, since no built-in rule sees `px` inside
//   `@container`.
// - border-width-variable: a border width comes from a variable, 1px included.
import stylelint from "stylelint";

const { createPlugin, utils } = stylelint;

const REM = "lumos/rem-instead-of-px";
const BORDER = "lumos/border-width-variable";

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

remRule.ruleName = REM;
remRule.messages = remMessages;
borderRule.ruleName = BORDER;
borderRule.messages = borderMessages;

export default [createPlugin(REM, remRule), createPlugin(BORDER, borderRule)];
