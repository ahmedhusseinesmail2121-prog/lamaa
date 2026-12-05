// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', '.bundle-check*/*', '.expo/*'] },
  {
    // React Compiler style hints: useful as warnings, not build blockers.
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'import/namespace': 'off', // false positives on expo-notifications re-exports (e.g. AndroidImportance)
    },
  },
]);
