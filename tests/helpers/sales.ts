// Apoio dos testes de vendas: gateway em escala de teste, worker até esvaziar, espera por condição.
import { setTimeout as sleep } from 'node:timers/promises';
import type pg from 'pg';
import type { Db } from '../../src/db/client.js';
import { createSimulatedGateway, type PaymentGateway } from '../../src/sales/gateway.js';
import { processDueGatewayRequests } from '../../src/sales/gateway-worker.js';

export const TEST_SCALE = 0.01;
export const CARD = {
  approvedFast: '4000000000000001',
  declinedFast: '4000000000000002',
  approvedSlow: '4000000000000003',
  declinedSlow: '4000000000000004',
  other: '4000000000009999',
} as const;

export function testGateway(scale = TEST_SCALE): PaymentGateway {
  return createSimulatedGateway({ scale });
}

export async function waitFor(cond: () => Promise<boolean>, timeoutMs = 5000, stepMs = 10): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (!(await cond())) {
    if (Date.now() > until) throw new Error('waitFor: tempo esgotado');
    await sleep(stepMs);
  }
}

/** Antecipa todos os pedidos agendados (respond_at no passado), sem esperar o atraso. */
export async function makeAllDue(pool: pg.Pool): Promise<void> {
  await pool.query(`update gateway_requests set respond_at = now() - interval '1 millisecond' where status = 'scheduled'`);
}

/** Roda processDueGatewayRequests até não sobrar pedido agendado (com limite de tempo). */
export async function drainGateway(db: Db, pool: pg.Pool, timeoutMs = 10_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    await processDueGatewayRequests(db);
    const r = await pool.query(`select count(*)::int as n from gateway_requests where status = 'scheduled'`);
    if (r.rows[0].n === 0) return;
    if (Date.now() > until) throw new Error(`drainGateway: ${r.rows[0].n} pedidos ainda agendados`);
    await sleep(10);
  }
}
