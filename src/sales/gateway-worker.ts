// Ponto de extensão do worker de respostas do gateway (docs/arquitetura.md 4.2). Vazio na F01;
// a F03 implementa o laço sem precisar tocar em src/main.ts.
import type { Db } from '../db/client.js';

export type GatewayWorker = { stop(): Promise<void> };

export function startGatewayWorker(_db: Db): GatewayWorker {
  return { stop: async () => {} };
}
