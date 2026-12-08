// Ponto de extensão do check-in (F06) na página de gestão. A F06 escreve só neste arquivo: a seção renderizada
// pela página de gestão e as rotas dela, registradas dentro de organizerRoutes (herdam requireOrganizer).
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import type { OwnEvent } from '../../events/organizer-events.js';
import { html, type SafeHtml } from '../html.js';

export type CheckinState = { message?: string; code?: string };

/** Seção de check-in da página de gestão. Vazia na F04. */
export function renderCheckinSection(_event: OwnEvent, _state?: CheckinState): SafeHtml {
  return html``;
}

/** Rotas de check-in. Vazio na F04. */
export async function checkinRoutes(_app: FastifyInstance, _opts: { db: Db }): Promise<void> {}
