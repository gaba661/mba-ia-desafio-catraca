// "Meus ingressos" (F05, R09): GET /meus-ingressos, só participante, só os ingressos da própria conta.
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { formatDateTime } from '../../domain/dates.js';
import { TICKET_STATUS_LABEL } from '../../domain/messages.js';
import { formatCents } from '../../domain/money.js';
import { listMyTickets, type MyTicket } from '../../sales/my-tickets.js';
import { requireParticipant } from '../guards.js';
import { html, sendHtml, type SafeHtml } from '../html.js';
import { layout } from '../layout.js';

export type MyTicketsOptions = { db: Db };

/** Textos próprios da página (os rótulos de status vêm de messages.ts). */
export const MY_TICKETS_TEXT = {
  title: 'Meus ingressos',
  empty: 'Você ainda não tem ingressos.',
  storefront: 'Ver eventos à venda',
  event: 'Evento',
  date: 'Data',
  status: 'Status',
  code: 'Código',
  paid: 'Valor pago',
} as const;

/** Tabela com uma linha por ingresso, ou o texto de lista vazia. */
export function ticketRowsHtml(list: readonly MyTicket[]): SafeHtml {
  const T = MY_TICKETS_TEXT;
  if (list.length === 0) return html`<p>${T.empty} <a href="/">${T.storefront}</a></p>`;
  const rows = list.map((t) => html`<tr><td>${t.eventName}</td><td>${formatDateTime(t.eventStartsAt)}</td><td><span class="status status-${t.status}">${TICKET_STATUS_LABEL[t.status]}</span></td>
<td><code>${t.code}</code></td><td>${formatCents(t.priceCents)}</td></tr>
`);
  return html`<table class="ingressos"><thead><tr><th>${T.event}</th><th>${T.date}</th><th>${T.status}</th><th>${T.code}</th><th>${T.paid}</th></tr></thead>
<tbody>${rows}</tbody></table>`;
}

export async function myTicketsRoutes(app: FastifyInstance, opts: MyTicketsOptions): Promise<void> {
  app.get('/meus-ingressos', { preHandler: requireParticipant }, async (req, reply) => {
    const list = await listMyTickets(opts.db, req.currentUser!.id);
    return sendHtml(reply, 200, layout({
      title: MY_TICKETS_TEXT.title,
      user: req.currentUser,
      body: html`<h1>${MY_TICKETS_TEXT.title}</h1>
${ticketRowsHtml(list)}`,
    }));
  });
}
