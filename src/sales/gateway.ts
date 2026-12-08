// Gateway de pagamento (R06, R08). O simulado só agenda a resposta em gateway_requests, na transação da
// compra; quem entrega é o worker (gateway-worker.ts). O número do cartão nunca é persistido.
import { sql } from 'drizzle-orm';
import { cardOutcome, gatewayDelayMs } from '../domain/gateway-outcome.js';
import type { Tx } from './tx.js';

export interface PaymentGateway {
  requestCharge(tx: Tx, ticketId: string, cardNumber: string): Promise<void>;
}

export function createSimulatedGateway(opts: { scale: number; rand?: () => number }): PaymentGateway {
  return {
    async requestCharge(tx, ticketId, cardNumber) {
      const { outcome, speed } = cardOutcome(cardNumber);
      const delayMs = gatewayDelayMs(speed, opts.scale, opts.rand);
      await tx.execute(sql`
        insert into gateway_requests (ticket_id, outcome, respond_at)
        values (${ticketId}, ${outcome}, now() + make_interval(secs => ${delayMs}::double precision / 1000.0))`);
    },
  };
}
