// Página inicial provisória (F01). A F05 substitui este arquivo pela vitrine.
import type { FastifyInstance } from 'fastify';
import { html, sendHtml } from '../html.js';
import { layout } from '../layout.js';

export async function storefrontRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async (req, reply) =>
    sendHtml(
      reply,
      200,
      layout({
        title: 'Vitrine',
        user: req.currentUser,
        body: html`<h1>Catraca</h1><p>Ingressos para eventos pequenos. A vitrine de eventos chega em breve.</p>`,
      }),
    ),
  );
}
