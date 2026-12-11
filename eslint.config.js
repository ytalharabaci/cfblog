import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const ORDER = ['core', 'renderer', 'blocks', 'islands', 'themes', 'worker', 'admin', 'cli'];

/** Paketin yalnızca izin verilen paketleri import edebilmesini sağlar (bkz. CLAUDE.md §5). */
function boundary(name, allowed) {
  const forbidden = ORDER.filter((other) => other !== name && !allowed.includes(other));
  return {
    files: [`packages/${name}/src/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: forbidden.flatMap((other) => [`@cfblog/${other}`, `@cfblog/${other}/*`]),
              message: `"${name}" bu pakete bağımlı olamaz.`,
            },
            { group: ['../../../*'], message: 'Paketlere adıyla eriş.' },
          ],
        },
      ],
    },
  };
}

export default tseslint.config(
  {
    ignores: [
      'dist-demo/',
      '.tsbuild/',
      '.cloudflare/',
      'packages/cli/release/',
      '**/node_modules/',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
    },
  },
  {
    // Portlar async'tir; bellekteki karşılıkları beklemeden döner.
    files: ['**/test/**/*.ts', '**/testing/**/*.ts'],
    rules: {
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/no-confusing-void-expression': 'off',
    },
  },
  {
    files: ['packages/themes/*/assets/**/*.js'],
    languageOptions: {
      globals: {
        addEventListener: 'readonly',
        document: 'readonly',
        innerHeight: 'readonly',
        localStorage: 'readonly',
        matchMedia: 'readonly',
        requestAnimationFrame: 'readonly',
      },
    },
    rules: { 'no-empty': ['error', { allowEmptyCatch: true }] },
  },
  { files: ['packages/admin/**/*.{ts,tsx}'], ...reactHooks.configs.flat.recommended },
  boundary('core', []),
  boundary('renderer', ['core']),
  boundary('blocks', ['core', 'renderer']),
  boundary('islands', ['core']),
  boundary('themes', ['core', 'renderer']),
  boundary('worker', ['core']),
  boundary('admin', ['core', 'renderer', 'blocks', 'islands', 'themes']),
  boundary('cli', ['core']),
  prettier,
);
