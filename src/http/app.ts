// Monta o app Fastify. As features registram as rotas delas aqui.
import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type { Env } from '../config/env.js';
import type { Db } from '../db/client.js';
import { healthRoutes } from './routes/health.js';
import { partnerApiRoutes } from './routes/partner-api.js';
import { storefrontRoutes } from './routes/storefront.js';

export type AppDeps = { db: Db; env: Env; logger?: FastifyServerOptions['logger'] };

export async function buildApp({ db, env, logger = false }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger });
  await app.register(cookie);
  await app.register(formbody);
  await app.register(healthRoutes, { db });
  await app.register(storefrontRoutes);
  await app.register(partnerApiRoutes, { prefix: '/api/partner', db, env });
  return app;
}
