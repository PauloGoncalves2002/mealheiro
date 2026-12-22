// Só o que apanha erros a sério, como um nome que não existe.
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules', 'android', 'dist'] },
  { files: ['**/*.js', '**/*.mjs'], languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } }, globals: { ...globals.node, ...globals.browser } }, rules: { 'no-undef': 'error', 'no-unreachable': 'error', 'no-dupe-keys': 'error', 'no-const-assign': 'error', 'no-use-before-define': ['error', { functions: false, variables: false }] } },
];
