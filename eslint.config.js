import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['.venv/**', 'dist/**', 'node_modules/**', 'site/**'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
);
