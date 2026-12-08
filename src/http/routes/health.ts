import type { FastifyInstance } from 'fastify';
import { pingDb, type Db } from '../../db/client.js';

export async function healthRoutes(app: FastifyInstance, opts: { db: Db }): Promise<void> {
  app.get('/health', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
    try {
      await pingDb(opts.db);
      return reply.code(200).send({ status: 'ok' });
    } catch {
      return reply.code(503).send({ status: 'error' });
    }
  });
}
