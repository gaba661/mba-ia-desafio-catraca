// API de parceiros (docs/arquitetura.md 4.7), registrada com prefix '/api/partner'. Ordem fixa do brief:
// 401 (hook onRequest, antes do corpo, vale para qualquer caminho do prefixo) → 422 (corpo) → 404 → 409.
import type { FastifyError, FastifyInstance, FastifyReply } from 'fastify';
import type { Env } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import { toIsoOffset } from '../../domain/dates.js';
import { API_ERROR } from '../../domain/messages.js';
import { parsePurchaseBody } from '../../domain/purchase-input.js';
import { listOnSaleEvents } from '../../sales/availability.js';
import { createSimulatedGateway } from '../../sales/gateway.js';
import { isValidPartnerKey } from '../../sales/partner-keys.js';
import { purchaseTicket, type PurchaseError } from '../../sales/purchase.js';
import { findTicket } from '../../sales/tickets.js';

export type PartnerApiOptions = { db: Db; env: Pick<Env, 'GATEWAY_DELAY_SCALE'> };

const PURCHASE_STATUS: Readonly<Record<PurchaseError, number>> = {
  invalid_request: 422,
  event_not_available: 404,
  sold_out: 409,
};

/** Só application/json (com ou sem parâmetros); formulário e texto puro são corpo inválido. */
const isJson = (contentType: string | undefined) =>
  (contentType ?? '').split(';')[0]!.trim().toLowerCase() === 'application/json';

const fail = (reply: FastifyReply, status: number, error: string) => reply.code(status).send({ error });

export async function partnerApiRoutes(app: FastifyInstance, opts: PartnerApiOptions): Promise<void> {
  const { db } = opts;
  const gateway = createSimulatedGateway({ scale: opts.env.GATEWAY_DELAY_SCALE });

  app.addHook('onRequest', async (req, reply) => {
    const raw = req.headers['x-api-key'];
    const key = Array.isArray(raw) ? undefined : raw;
    if (!(await isValidPartnerKey(db, key))) return fail(reply, 401, API_ERROR.unauthorized);
  });

  app.setErrorHandler((err: FastifyError, req, reply) => {
    // Erros de parsing/tipo de conteúdo do Fastify (JSON malformado, corpo vazio, 415, 413) → 422.
    const status = err.statusCode ?? 500;
    if ((typeof err.code === 'string' && err.code.startsWith('FST_ERR_CTP_')) || (status >= 400 && status < 500)) {
      return fail(reply, 422, API_ERROR.invalidRequest);
    }
    req.log.error(err);
    return fail(reply, 500, 'internal');
  });

  app.setNotFoundHandler((_req, reply) => fail(reply, 404, 'not_found'));

  app.get('/events', async () => {
    const list = await listOnSaleEvents(db);
    return list.map((e) => ({
      id: e.id,
      name: e.name,
      startsAt: toIsoOffset(e.startsAt),
      priceCents: e.priceCents,
      availableSeats: e.availableSeats,
    }));
  });

  app.post<{ Params: { eventId: string } }>('/events/:eventId/purchases', async (req, reply) => {
    const body = isJson(req.headers['content-type']) ? parsePurchaseBody(req.body) : { ok: false as const };
    if (!body.ok) return fail(reply, 422, API_ERROR.invalidRequest);
    const r = await purchaseTicket(
      { db, gateway },
      { eventId: req.params.eventId, cardNumber: body.cardNumber, buyer: { channel: 'partner', email: body.buyerEmail } },
    );
    if (!r.ok) return fail(reply, PURCHASE_STATUS[r.error], r.error);
    return reply.code(202).send({ ticketId: r.ticket.id, code: r.ticket.code, status: r.ticket.status });
  });

  app.get<{ Params: { ticketId: string } }>('/tickets/:ticketId', async (req, reply) => {
    const t = await findTicket(db, req.params.ticketId);
    if (!t) return fail(reply, 404, API_ERROR.ticketNotFound);
    return { ticketId: t.ticketId, code: t.code, eventId: t.eventId, status: t.status, checkedIn: t.checkedIn };
  });
}
