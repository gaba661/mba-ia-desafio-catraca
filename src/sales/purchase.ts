// purchaseTicket (docs/arquitetura.md 4.1): a única função de compra, para API (F03) e vitrine (F05).
// Uma transação READ COMMITTED: valida → UPDATE condicional em events.occupied (concede a vaga e devolve o
// preço vigente) → zero linhas: 404 ou 409 pelo status → INSERT do ingresso pendente → pedido ao gateway.
import { and, eq, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { events, tickets } from '../db/schema.js';
import { newId } from '../domain/ids.js';
import { isValidBuyerEmail, isValidCardNumber } from '../domain/purchase-input.js';
import { newTicketCode } from '../domain/ticket-code.js';
import type { PaymentGateway } from './gateway.js';
import { pgError } from './tx.js';

export type PurchaseBuyer = { channel: 'partner'; email: string } | { channel: 'web'; userId: string };
export type PurchaseInput = { eventId: string; cardNumber: string; buyer: PurchaseBuyer };
export type PurchaseError = 'invalid_request' | 'event_not_available' | 'sold_out';
export type PurchasedTicket = { id: string; code: string; eventId: string; status: 'pending'; priceCents: number };
export type PurchaseResult = { ok: true; ticket: PurchasedTicket } | { ok: false; error: PurchaseError };
export type PurchaseDeps = { db: Db; gateway: PaymentGateway; newCode?: () => string };

export const CODE_ATTEMPTS = 5;

export class TicketCodeExhaustedError extends Error {
  constructor() {
    super(`não foi possível gerar código único de ingresso em ${CODE_ATTEMPTS} tentativas`);
    this.name = 'TicketCodeExhaustedError';
  }
}

function isValidInput(input: PurchaseInput): boolean {
  if (!isValidCardNumber(input.cardNumber)) return false;
  if (input.buyer.channel === 'partner') return isValidBuyerEmail(input.buyer.email);
  return typeof input.buyer.userId === 'string' && input.buyer.userId.length > 0;
}

export async function purchaseTicket(deps: PurchaseDeps, input: PurchaseInput): Promise<PurchaseResult> {
  if (!isValidInput(input)) return { ok: false, error: 'invalid_request' };
  const newCode = deps.newCode ?? newTicketCode;

  return deps.db.transaction(async (tx) => {
    const granted = await tx
      .update(events)
      .set({ occupied: sql`${events.occupied} + 1`, updatedAt: sql`now()` })
      .where(and(eq(events.id, input.eventId), eq(events.status, 'published'), lt(events.occupied, events.capacity)))
      .returning({ priceCents: events.priceCents });
    const row = granted[0];
    if (!row) {
      const found = await tx.select({ status: events.status }).from(events).where(eq(events.id, input.eventId));
      const status = found[0]?.status;
      return { ok: false as const, error: status === 'published' ? 'sold_out' as const : 'event_not_available' as const };
    }

    const id = newId('tkt');
    const buyer = input.buyer.channel === 'partner'
      ? { channel: 'partner' as const, buyerEmail: input.buyer.email.trim(), userId: null }
      : { channel: 'web' as const, userId: input.buyer.userId, buyerEmail: null };
    let code = '';
    for (let attempt = 1; ; attempt++) {
      code = newCode();
      try {
        // SAVEPOINT: a colisão de código aborta só o INSERT, não a vaga já reservada.
        await tx.transaction(async (sp) => {
          await sp.insert(tickets).values({
            id, eventId: input.eventId, code, status: 'pending', priceCents: row.priceCents, ...buyer,
          });
        });
        break;
      } catch (e) {
        const pe = pgError(e);
        if (pe.code !== '23505' || pe.constraint !== 'tickets_code_unique') throw e;
        if (attempt >= CODE_ATTEMPTS) throw new TicketCodeExhaustedError();
      }
    }

    await deps.gateway.requestCharge(tx, id, input.cardNumber);
    return {
      ok: true as const,
      ticket: { id, code, eventId: input.eventId, status: 'pending' as const, priceCents: row.priceCents },
    };
  });
}
