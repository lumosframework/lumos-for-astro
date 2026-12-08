// Lumos's own ESLint rules, for the `<style>` tags of .astro files.

// The tag's attributes as written, such as `is:global`.
const attributes = (element) =>
  element.openingElement.attributes.map(({ name }) =>
    name?.type === "JSXNamespacedName"
      ? `${name.namespace.name}:${name.name.name}`
      : name?.name,
  );

const styleTags = (check) => ({
  JSXElement(node) {
    if (node.openingElement.name.name === "style") check(node);
  },
});

const globalOrInline = {
  meta: {
    type: "suggestion",
    docs: { description: "Style tags are is:global or is:inline" },
    messages: { missing: "Add is:global or is:inline to this style tag." },
    schema: [],
  },
  create: (context) =>
    styleTags((node) => {
      const found = attributes(node);
      if (found.includes("is:global") || found.includes("is:inline")) return;
      context.report({ node: node.openingElement, messageId: "missing" });
    }),
};

const inNoscript = (node) => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.openingElement?.name.name === "noscript") return true;
  }
  return false;
};

const globalLayer = {
  meta: {
    type: "suggestion",
    docs: { description: "Global styles sit inside @layer components" },
    messages: {
      missing:
        "Put the styles of this global style tag inside @layer components.",
    },
    schema: [],
  },
  create: (context) =>
    styleTags((node) => {
      if (!attributes(node).includes("is:global") || !node.closingElement) {
        return;
      }
      // A no-JS fallback has to beat the components it overrides.
      if (inNoscript(node)) return;
      const css = context.sourceCode.text
        .slice(node.openingElement.range[1], node.closingElement.range[0])
        // Comments and strings can mention @layer without using it.
        .replace(
          /\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,
          " ",
        )
        .replace(/(^|\s)\/\/.*$/gm, "$1");
      // A block, not the `@layer components;` statement, which holds no styles.
      const layered = /@layer\s+components(?:\.[\w-]+)*\s*\{/.test(css);
      if (!css.trim() || layered) return;
      context.report({ node: node.openingElement, messageId: "missing" });
    }),
};

export default {
  rules: {
    "style-global-or-inline": globalOrInline,
    "global-style-layer": globalLayer,
  },
};
