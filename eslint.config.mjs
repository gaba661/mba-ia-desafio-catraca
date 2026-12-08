// Lint com --max-warnings=0. As regras de camada de AGENTS.md viram erro aqui.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const nodeGlobals = Object.fromEntries(
  [
    'process', 'console', 'Buffer', 'URL', 'URLSearchParams', 'fetch', 'AbortController', 'AbortSignal',
    'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate',
    'SharedArrayBuffer', 'Atomics', 'TextEncoder', 'TextDecoder', 'structuredClone', 'queueMicrotask',
  ].map((g) => [g, 'readonly']),
);

const processEnvRule = [
  'error',
  { object: 'process', property: 'env', message: 'process.env só em src/config/env.ts (use loadEnv()).' },
];

export default tseslint.config(
  { ignores: ['node_modules/', 'dist/', 'coverage/', '.runs/', 'src/db/migrations/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: nodeGlobals },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    rules: { 'no-restricted-properties': processEnvRule },
  },
  {
    files: ['src/config/env.ts'],
    rules: { 'no-restricted-properties': 'off' },
  },
  {
    // domain/: regras puras, sem banco, HTTP nem outras camadas.
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: ['pg', 'drizzle-orm', 'fastify'].map((name) => ({ name, message: 'domain/ não importa banco nem HTTP.' })),
        patterns: [{
          group: ['drizzle-orm/*', '@fastify/*', '**/db', '**/db/*', '**/sales', '**/sales/*', '**/events', '**/events/*', '**/http', '**/http/*', '**/config/*'],
          message: 'domain/ não importa db, sales, events, http nem config.',
        }],
      }],
    },
  },
  {
    // Rotas não falam SQL: chamam sales/, events/ ou funções de db/client.
    files: ['src/http/routes/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: [{ name: 'pg', message: 'Rotas não falam SQL.' }, { name: 'drizzle-orm', message: 'Rotas não falam SQL.' }],
        patterns: [{ group: ['drizzle-orm/*', '**/db/schema', '**/db/schema.js'], message: 'Rotas não falam SQL.' }],
      }],
    },
  },
);
