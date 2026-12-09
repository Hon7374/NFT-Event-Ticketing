import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/artifacts/**', '**/cache/**', '**/typechain-types/**', 'packages/contracts/types/**', '.agents/skills/**', '.cache/**', '.local/**', 'packages/shared/src/abi.ts', 'packages/shared/src/abi-v2.ts'] },
  js.configs.recommended, ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.node, ...globals.browser } }, rules: { '@typescript-eslint/no-explicit-any': 'error', '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] } },
  { files: ['packages/contracts/hardhat.config.cjs', 'packages/contracts/scripts/hardhat-cli.cjs'], rules: { '@typescript-eslint/no-require-imports': 'off' } }
);
