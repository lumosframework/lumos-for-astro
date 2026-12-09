// Lumos's own ESLint rules, for the styling of .astro files.
import { readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("./src/", import.meta.url));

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

const inNoscript = (node) => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.openingElement?.name.name === "noscript") return true;
  }
  return false;
};

const globalOrInline = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Style tags must be marked is:global or is:inline, or Astro scopes them to one component",
    },
    messages: { missing: "Add is:global or is:inline to this style tag." },
    schema: [],
  },
  create: (context) =>
    styleTags((node) => {
      // Astro leaves a no-JS fallback as written.
      if (inNoscript(node)) return;
      const found = attributes(node);
      if (found.includes("is:global") || found.includes("is:inline")) return;
      context.report({ node: node.openingElement, messageId: "missing" });
    }),
};

const globalLayer = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Global styles go inside @layer components so they stay in the right order",
    },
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

// The classes a component may be given. Read on every run, so new ones count.
const sharedClasses = () => {
  const names = new Set();
  // base.css holds the theme and text style classes.
  for (const file of ["utilities.css", "patterns.css", "base.css"]) {
    let css;
    try {
      css = readFileSync(resolve(src, "styles", file), "utf8");
    } catch {
      continue;
    }
    css = css.replace(/\/\*[\s\S]*?\*\/|"[^"\n]*"|'[^'\n]*'/g, " ");
    // Only selectors: the text leading up to a `{`.
    for (const [selector] of css.matchAll(/[^{};]+(?=\{)/g)) {
      for (const [, name] of selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
        names.add(name);
      }
    }
  }
  return names;
};

// The component library, not the content and section components of a site.
const libraryFiles =
  /^(?:Button\.astro$|(?:form|global|interactive|item|media|typography|utility|wrapper)\/.+\.astro$)/;

const isLibraryImport = (source, filename) => {
  let path;
  if (source.startsWith("@/")) path = resolve(src, source.slice(2));
  else if (source.startsWith(".")) path = resolve(dirname(filename), source);
  else return false;
  return libraryFiles.test(
    relative(resolve(src, "components"), path).split(sep).join("/"),
  );
};

// The strings written out in an attribute value. Anything computed is left out.
const writtenStrings = (node) => {
  switch (node?.type) {
    case "Literal":
      return typeof node.value === "string" ? [node.value] : [];
    case "JSXExpressionContainer":
      return writtenStrings(node.expression);
    case "TemplateLiteral":
      return node.expressions.length ? [] : [node.quasis[0].value.cooked];
    case "ArrayExpression":
      return node.elements.flatMap(writtenStrings);
    default:
      return [];
  }
};

// The class strings of one attribute, for the props that hand classes on.
const classStrings = ({ name, value }) => {
  if (name?.type === "JSXNamespacedName") {
    const isClassList =
      name.namespace.name === "class" && name.name.name === "list";
    return isClassList ? writtenStrings(value) : [];
  }
  if (name?.name === "class" || name?.name === "containerClass") {
    return writtenStrings(value);
  }
  if (name?.name !== "containerAttrs") return [];
  return (value?.expression?.properties ?? [])
    .filter(({ key }) => (key?.name ?? key?.value) === "class")
    .flatMap((property) => writtenStrings(property.value));
};

const componentClasses = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Library components take only utility classes, not your own custom classes",
    },
    messages: {
      custom:
        '"{{name}}" is a custom class on <{{component}}>. Use a utility class instead, or add a variant to the component for a new look.',
    },
    schema: [],
  },
  create(context) {
    const library = new Set();
    let allowed;
    return {
      ImportDeclaration(node) {
        if (!isLibraryImport(node.source.value, context.filename)) return;
        for (const { local } of node.specifiers) library.add(local.name);
      },
      JSXOpeningElement(node) {
        const component = node.name.name;
        if (!library.has(component)) return;
        for (const attribute of node.attributes) {
          if (attribute.type !== "JSXAttribute") continue;
          const names = classStrings(attribute).join(" ").split(/\s+/);
          for (const name of names.filter(Boolean)) {
            allowed ??= sharedClasses();
            if (allowed.has(name)) continue;
            context.report({
              node: attribute,
              messageId: "custom",
              data: { name, component },
            });
          }
        }
      },
    };
  },
};

export default {
  rules: {
    "style-global-or-inline": globalOrInline,
    "global-style-layer": globalLayer,
    "utility-classes-on-components": componentClasses,
  },
};
