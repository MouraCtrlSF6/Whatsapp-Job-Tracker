import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import stylistic from '@stylistic/eslint-plugin'
import local from './tooling/style-rules.mjs'

const style = {
  curly: ['error', 'all'],
  'prefer-const': 'error',
  'no-var': 'error',
  'local/multiline-arguments': 'error',
  'local/module-order': 'error',
  '@stylistic/indent': ['error', 2, { SwitchCase: 1 }],
  '@stylistic/semi': ['error', 'never'],
  '@stylistic/no-trailing-spaces': 'error',
  '@stylistic/lines-between-class-members': ['error', 'always'],
  '@stylistic/brace-style': ['error', '1tbs', { allowSingleLine: false }],
  '@stylistic/object-curly-newline': [
    'error',
    {
      ObjectExpression: {
        minProperties: 2,
        multiline: true,
        consistent: true,
      },
      TSInterfaceBody: {
        minProperties: 2,
        multiline: true,
        consistent: true,
      },
      TSTypeLiteral: {
        minProperties: 2,
        multiline: true,
        consistent: true,
      },
    },
  ],
  '@stylistic/object-property-newline': [
    'error',
    { allowAllPropertiesOnSameLine: false },
  ],
  '@stylistic/padding-line-between-statements': [
    'error',
    {
      blankLine: 'always',
      prev: '*',
      next: ['const', 'let', 'return', 'if', 'for', 'throw', 'try', 'switch'],
    },
    {
      blankLine: 'always',
      prev: ['const', 'let', 'block-like'],
      next: '*',
    },
    {
      blankLine: 'always',
      prev: 'export',
      next: 'export',
    },
  ],
}

const configuration = [
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'coverage/**',
      'data/**',
      'secrets/**',
      '.agents/**',
    ],
  },
  {
    files: ['**/*.js', '**/*.mjs', '**/*.ts'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        URL: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        fetch: 'readonly',
        AbortSignal: 'readonly',
        TextDecoder: 'readonly',
        structuredClone: 'readonly',
        NodeJS: 'readonly',
      },
    },
    plugins: {
      '@stylistic': stylistic,
      local,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...style,
    },
  },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      'no-undef': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
    },
  },
]

export default configuration
