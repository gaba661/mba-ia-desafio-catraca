// Monta o app Fastify. As features registram as rotas delas aqui.
import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type { Env } from '../config/env.js';
import type { Db } from '../db/client.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { myTicketsRoutes } from './routes/my-tickets.js';
import { organizerRoutes } from './routes/organizer.js';
import { partnerApiRoutes } from './routes/partner-api.js';
import { storefrontRoutes } from './routes/storefront.js';
import { registerSession } from './session.js';

export type AppDeps = { db: Db; env: Env; logger?: FastifyServerOptions['logger'] };

export async function buildApp({ db, env, logger = false }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger });
  await app.register(cookie);
  await app.register(formbody);
  registerSession(app, db);
  await app.register(healthRoutes, { db });
  await app.register(storefrontRoutes, { db, env });
  await app.register(authRoutes, { db, env });
  await app.register(organizerRoutes, { db });
  await app.register(myTicketsRoutes, { db });
  await app.register(partnerApiRoutes, { prefix: '/api/partner', db, env });
  return app;
}
