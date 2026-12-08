// Vitrine pública (F05): GET / (eventos à venda), GET /eventos/:id (página do evento) e
// POST /eventos/:id/comprar (compra pelo navegador, a mesma purchaseTicket da API, canal 'web').
// Só eventos 'published' aparecem ou vendem (R02); sem vaga, `Ingressos esgotados` no lugar da compra (R07).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Env } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import { formatDateTime } from '../../domain/dates.js';
import { SOLD_OUT, TEXT } from '../../domain/messages.js';
import { formatCents } from '../../domain/money.js';
import { findPublishedEvent } from '../../events/public-events.js';
import { listOnSaleEvents, type OnSaleEvent } from '../../sales/availability.js';
import { createSimulatedGateway } from '../../sales/gateway.js';
import { purchaseTicket } from '../../sales/purchase.js';
import { requireParticipant } from '../guards.js';
import { html, sendHtml, type SafeHtml } from '../html.js';
import { layout } from '../layout.js';

export type StorefrontOptions = { db: Db; env: Pick<Env, 'GATEWAY_DELAY_SCALE'> };

/** Textos próprios da vitrine (os do brief vêm de messages.ts). */
export const STOREFRONT_TEXT = {
  title: 'Eventos à venda',
  empty: 'Nenhum evento à venda no momento.',
  date: 'Data',
  venue: 'Local',
  price: 'Preço',
  seats: 'Vagas disponíveis',
  cardNumber: 'Número do cartão',
  buy: 'Comprar',
} as const;

const eventPath = (id: string) => `/eventos/${id}`;

function eventDetails(e: OnSaleEvent): SafeHtml {
  const T = STOREFRONT_TEXT;
  return html`<dl class="evento"><dt>${T.date}</dt><dd>${formatDateTime(e.startsAt)}</dd><dt>${T.venue}</dt><dd>${e.venue}</dd>
<dt>${T.price}</dt><dd>${formatCents(e.priceCents)}</dd><dt>${T.seats}</dt><dd>${e.availableSeats}</dd></dl>`;
}

const soldOutHtml = html`<p class="esgotado">${SOLD_OUT}</p>`;

/** Card da vitrine: começa pelo link do nome; nenhum outro link de evento dentro dele. */
export function eventCardHtml(e: OnSaleEvent): SafeHtml {
  return html`<li class="evento">
<h2><a href="${eventPath(e.id)}">${e.name}</a></h2>
${eventDetails(e)}
${e.availableSeats === 0 ? soldOutHtml : ''}
</li>`;
}

/** Formulário de compra, ou `Ingressos esgotados` no lugar dele (sem vaga ou forçado). */
export function buyBlockHtml(e: OnSaleEvent, opts: { soldOut?: boolean; error?: string } = {}): SafeHtml {
  const error = opts.error ? html`<p class="erro">${opts.error}</p>` : '';
  if (opts.soldOut || e.availableSeats === 0) return html`${error}${soldOutHtml}`;
  return html`${error}<form method="post" action="${eventPath(e.id)}/comprar"><label>${STOREFRONT_TEXT.cardNumber} <input type="text" name="cardNumber" inputmode="numeric" autocomplete="cc-number" required></label><button type="submit">${STOREFRONT_TEXT.buy}</button></form>`;
}

function eventPage(
  req: FastifyRequest, reply: FastifyReply, status: number, e: OnSaleEvent,
  opts: { soldOut?: boolean; error?: string } = {},
): FastifyReply {
  return sendHtml(reply, status, layout({
    title: e.name,
    user: req.currentUser,
    body: html`<h1>${e.name}</h1>
${eventDetails(e)}
${buyBlockHtml(e, opts)}`,
  }));
}

/** Rascunho, cancelado e inexistente: a mesma página, sem id nem dados do evento. */
function notFound(req: FastifyRequest, reply: FastifyReply): FastifyReply {
  return sendHtml(reply, 404, layout({
    title: TEXT.eventNotFound,
    user: req.currentUser,
    body: html`<h1>${TEXT.eventNotFound}</h1><p><a href="/">${STOREFRONT_TEXT.title}</a></p>`,
  }));
}

export async function storefrontRoutes(app: FastifyInstance, opts: StorefrontOptions): Promise<void> {
  const { db } = opts;
  const gateway = createSimulatedGateway({ scale: opts.env.GATEWAY_DELAY_SCALE });

  app.get('/', async (req, reply) => {
    const list = await listOnSaleEvents(db);
    const body = list.length
      ? html`<ul class="vitrine">
${list.map((e) => html`${eventCardHtml(e)}\n`)}</ul>`
      : html`<p>${STOREFRONT_TEXT.empty}</p>`;
    return sendHtml(reply, 200, layout({
      title: STOREFRONT_TEXT.title,
      user: req.currentUser,
      body: html`<h1>${STOREFRONT_TEXT.title}</h1>
${body}`,
    }));
  });

  app.get<{ Params: { id: string } }>('/eventos/:id', async (req, reply) => {
    const e = await findPublishedEvent(db, req.params.id);
    return e ? eventPage(req, reply, 200, e) : notFound(req, reply);
  });

  app.post<{ Params: { id: string }; Body: unknown }>(
    '/eventos/:id/comprar',
    { preHandler: requireParticipant },
    async (req, reply) => {
      const eventId = req.params.id;
      const body = req.body as Record<string, unknown> | null | undefined;
      const cardNumber = typeof body?.cardNumber === 'string' ? body.cardNumber : '';
      const r = await purchaseTicket(
        { db, gateway },
        { eventId, cardNumber, buyer: { channel: 'web', userId: req.currentUser!.id } },
      );
      if (r.ok) return reply.code(303).header('Cache-Control', 'no-store').header('Location', '/meus-ingressos').send();
      if (r.error === 'event_not_available') return notFound(req, reply);
      const e = await findPublishedEvent(db, eventId);
      if (!e) return notFound(req, reply);
      if (r.error === 'sold_out') return eventPage(req, reply, 409, e, { soldOut: true });
      return eventPage(req, reply, 422, e, { error: TEXT.invalidCard });
    },
  );
}
