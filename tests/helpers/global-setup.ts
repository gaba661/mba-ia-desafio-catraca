// globalSetup dos projetos integration e concurrency: aplica a migration (com a trava de subida).
import { migrate, withStartupLock } from '../../src/db/migrate.js';
import { openTestDb } from './db.js';

export default async function setup(): Promise<void> {
  const t = openTestDb(2);
  try {
    await withStartupLock(t.pool, () => migrate(t.db));
  } finally {
    await t.close();
  }
}
