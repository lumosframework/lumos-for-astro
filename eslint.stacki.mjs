// Written by Stacki: the audits added from its Audits panel. The rules are in eslint.stacki.json; this file only
// loads them, with the plugins they need. Edit the rules there or in the panel.
import { readFileSync } from 'node:fs';
import pluginAstro from 'eslint-plugin-astro';

const settings = JSON.parse(readFileSync(new URL('./eslint.stacki.json', import.meta.url), 'utf8'));
// TypeScript files are read with the TypeScript parser when the project has it; without it they are left alone.
const typescript = await import('@typescript-eslint/parser').then((module) => module.default ?? module, () => undefined);

export default [
  // Generated and vendored folders: never code anyone writes by hand.
  { ignores: [".astro/**","dist/**","node_modules/**",".stacki/**",".vercel/**",".netlify/**",".output/**"] },
  ...pluginAstro.configs.base,
  ...(typescript === undefined ? [] : [{ files: ['**/*.{ts,tsx,mts,cts}'], languageOptions: { parser: typescript } }]),
  { plugins: { "astro": pluginAstro }, rules: settings.rules },
];
