// Apoio dos testes de vendas: gateway em escala de teste, worker até esvaziar, espera por condição.
import { setTimeout as sleep } from 'node:timers/promises';
import { createSimulatedGateway, type PaymentGateway } from '../../src/sales/gateway.js';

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
