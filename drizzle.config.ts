import { defineConfig } from 'drizzle-kit';

// Só gera a migration SQL a partir do schema (npm run db:generate); não conecta no banco.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
});
