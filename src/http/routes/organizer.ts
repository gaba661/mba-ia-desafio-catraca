// Área de organizador. requireOrganizer vale para toda rota registrada neste plugin (a F04 acrescenta as dela
// aqui dentro). Toda consulta desta área leva o organizer_id da sessão.
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { requireOrganizer } from '../guards.js';
import { html, sendHtml } from '../html.js';
import { layout } from '../layout.js';

export async function organizerRoutes(app: FastifyInstance, _opts: { db: Db }): Promise<void> {
  app.addHook('preHandler', requireOrganizer);

  app.get('/organizador', async (req, reply) =>
    sendHtml(
      reply,
      200,
      layout({
        title: 'Meus eventos',
        user: req.currentUser,
        body: html`<h1>Meus eventos</h1><p>Nenhum evento por aqui ainda.</p>`,
      }),
    ),
  );
}
