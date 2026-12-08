// The assertions live in lighthouserc.stacki.json, which Stacki's Audits panel
// edits. This file only makes per-page exemptions:
// - /404 is noindex on purpose, so it skips the two audits about being indexed.
// - /example-components shows every component and its media on one page, so it
//   skips the page weight budget.
const { assertions } = require("./lighthouserc.stacki.json").ci.assert;

const without = (...audits) =>
  Object.fromEntries(
    Object.entries(assertions).filter(([audit]) => !audits.includes(audit)),
  );

// /404 is exempt at any depth, for sites with one per language.
const notFound = "/404(\\.html|/(index\\.html)?)?$";
// Only the page at the site root, so similarly named pages keep the budget.
const examples =
  "^https?://[^/]+/example-components(\\.html|/(index\\.html)?)?([?#].*)?$";

// Every matching entry applies, so each URL must match exactly one.
const others = `^(?!.*${notFound}|${examples.slice(1)}).*$`;

module.exports = {
  ci: {
    assert: {
      assertMatrix: [
        { matchingUrlPattern: others, assertions },
        {
          matchingUrlPattern: notFound,
          assertions: without("categories:seo", "is-crawlable"),
        },
        {
          matchingUrlPattern: examples,
          assertions: without("total-byte-weight"),
        },
      ],
    },
  },
};
