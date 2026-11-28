import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import stylistic from '@stylistic/eslint-plugin'
import projectStyle from './tooling/style-rules.mjs'

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      '.agents/**',
      'data/**',
      'secrets/**',
      'coverage/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: {
      '@stylistic': stylistic,
      'project-style': projectStyle,
    },
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
      },
    },
    rules: {
      curly: ['error', 'all'],
      'no-else-return': ['error', { allowElseIf: false }],
      'no-var': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
      '@stylistic/semi': ['error', 'never'],
      '@stylistic/list-style': [
        'error',
        {
          overrides: {
            ObjectExpression: { singleLine: { maxItems: 1 } },
            TSTypeLiteral: { singleLine: { maxItems: 1 } },
            TSInterfaceBody: { singleLine: { maxItems: 1 } },
            CallExpression: { singleLine: { maxItems: 2 } },
            NewExpression: { singleLine: { maxItems: 2 } },
          },
        },
      ],
      'project-style/multiline-arguments': 'error',
      'project-style/module-order': 'error',
      '@stylistic/brace-style': ['error', '1tbs', { allowSingleLine: false }],
      '@stylistic/comma-dangle': ['error', 'always-multiline'],
      '@stylistic/no-trailing-spaces': 'error',
      '@stylistic/lines-between-class-members': ['error', 'always'],
      '@stylistic/member-delimiter-style': [
        'error',
        {
          multiline: { delimiter: 'none' },
          singleline: {
            delimiter: 'semi',
            requireLast: false,
          },
        },
      ],
      '@stylistic/indent': ['error', 2, { SwitchCase: 1 }],
      '@stylistic/padding-line-between-statements': [
        'error',
        {
          blankLine: 'always',
          prev: [
            'const',
            'let',
            'var',
            'block-like',
            'export',
            'type',
            'interface',
            'enum',
          ],
          next: '*',
        },
        {
          blankLine: 'always',
          prev: '*',
          next: [
            'return',
            'throw',
            'if',
            'for',
            'while',
            'do',
            'switch',
            'try',
            'function',
            'class',
            'const',
            'let',
            'var',
            'export',
            'type',
            'interface',
            'enum',
            'break',
            'continue',
          ],
        },
        {
          blankLine: 'always',
          prev: { selector: 'ExpressionStatement:has(BlockStatement)' },
          next: '*',
        },
      ],
    },
  },
  {
    files: ['src/domain/**/*.ts', 'src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/adapters/**', '**/bootstrap/**'],
              message: 'Dependências devem apontar para dentro.',
            },
            {
              group: [
                'node:*',
                'openai',
                'openai/**',
                'baileys',
                '@googleapis/**',
                'zod',
                'pino',
                'dotenv',
                'cheerio',
                'ipaddr.js',
              ],
              message: 'Mantenha SDKs e I/O nos adaptadores.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '../application/**',
            '**/adapters/**',
            '**/bootstrap/**',
            'node:*',
            'zod',
          ],
        },
      ],
    },
  },
)
