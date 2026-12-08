// Gateway simulado (R08): o final do cartão decide o resultado e a faixa de atraso. Regra pura.

export type GatewayOutcome = 'approved' | 'declined';
export type GatewaySpeed = 'fast' | 'slow';

/** Faixas em ms (uniformes): dentro de "2 a 5 s" e "30 a 40 s" do brief, com folga (docs/arquitetura.md 4.2). */
export const GATEWAY_DELAY_MS: Readonly<Record<GatewaySpeed, readonly [number, number]>> = {
  fast: [2000, 3500],
  slow: [31000, 37000],
};

/** 0001 aprovado rápido; 0002 recusado rápido; 0003 aprovado lento; 0004 recusado lento; outro recusado rápido. */
export function cardOutcome(cardNumber: string): { outcome: GatewayOutcome; speed: GatewaySpeed } {
  switch (cardNumber.slice(-4)) {
    case '0001':
      return { outcome: 'approved', speed: 'fast' };
    case '0003':
      return { outcome: 'approved', speed: 'slow' };
    case '0004':
      return { outcome: 'declined', speed: 'slow' };
    default:
      return { outcome: 'declined', speed: 'fast' };
  }
}

/** Atraso sorteado na faixa da velocidade, multiplicado pela escala; inteiro em ms. */
export function gatewayDelayMs(speed: GatewaySpeed, scale: number, rand: () => number = Math.random): number {
  const [min, max] = GATEWAY_DELAY_MS[speed];
  return Math.round((min + rand() * (max - min)) * scale);
}
