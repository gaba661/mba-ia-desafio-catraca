// Check-in (F06) na página de gestão: a seção renderizada pela página e a rota de check-in, registradas dentro
// de organizerRoutes (herdam requireOrganizer). A decisão fica em domain/checkin.ts e o SQL em events/checkin.ts;
// aqui só HTML. A mensagem aparece só na resposta do POST (o GET nunca mostra nenhum dos cinco textos).
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { CHECKIN_MESSAGE } from '../../domain/checkin.js';
import { checkInByCode } from '../../events/checkin.js';
import type { OwnEvent } from '../../events/organizer-events.js';
import { html, type SafeHtml } from '../html.js';
import { sendManagementPage, sendNotFound } from './organizer.js';

/** `code` não é usado: o campo volta sempre vazio, pronto para o próximo ingresso. */
export type CheckinState = { message?: string; code?: string };

/** Seção de check-in, em qualquer status do evento (em cancelado, vale a lista de R10). */
export function renderCheckinSection(event: OwnEvent, state?: CheckinState): SafeHtml {
  const result = state?.message ? html`<p class="checkin-resultado" role="status">${state.message}</p>` : html``;
  return html`<section class="checkin"><h2>Check-in</h2>
<form method="post" action="/organizador/eventos/${event.id}/checkin">
<label>Código do ingresso <input type="text" name="code" autocomplete="off"></label>
<button type="submit">Fazer check-in</button>
</form>
${result}
</section>`;
}

type IdParams = { Params: { id: string } };

export async function checkinRoutes(app: FastifyInstance, { db }: { db: Db }): Promise<void> {
  app.post<IdParams>('/organizador/eventos/:id/checkin', async (req, reply) => {
    const id = req.params.id;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const outcome = await checkInByCode(db, req.currentUser!.id, id, body.code);
    if (outcome === 'not_found') return sendNotFound(req, reply);
    return sendManagementPage(req, reply, db, id, { checkin: { message: CHECKIN_MESSAGE[outcome] } });
  });
}
