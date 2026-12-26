// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Generated native dirs are built by `expo prebuild`; supabase/ holds the Deno Edge Function; showreel/ is the Remotion video with its own lint.
    ignores: ['dist/*', 'ios/*', 'android/*', 'supabase/*', 'showreel/*'],
  },
]);
