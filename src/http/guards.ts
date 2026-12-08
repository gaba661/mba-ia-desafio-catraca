// Guards de sessão e papel (docs/arquitetura.md 4.6). Assinatura de preHandler async do Fastify: quando
// bloqueia, envia a resposta e devolve `reply`.
import type { FastifyReply, FastifyRequest } from 'fastify';
import { safeNext } from '../domain/account.js';
import { TEXT } from '../domain/messages.js';
import { html, sendHtml } from './html.js';
import { layout } from './layout.js';

export const PARTICIPANT_ONLY = 'Acesso restrito a participantes';

/** Caminho do Referer quando é do mesmo host; senão null. */
function refererPath(req: FastifyRequest): string | null {
  const ref = req.headers.referer;
  const host = req.headers.host;
  if (!ref || !host) return null;
  try {
    const u = new URL(ref);
    if (u.host !== host) return null;
    return safeNext(u.pathname + u.search);
  } catch {
    return null;
  }
}

/**
 * Visitante → 302 /entrar?next=… . GET/HEAD: o próprio caminho pedido (com query). Outros métodos: caminho do
 * Referer do mesmo host (voltar para uma rota só-POST daria 404); sem ele, /entrar sem next.
 */
export function loginRedirect(req: FastifyRequest, reply: FastifyReply): FastifyReply {
  const next = req.method === 'GET' || req.method === 'HEAD' ? safeNext(req.url) : refererPath(req);
  const location = next ? `/entrar?next=${encodeURIComponent(next)}` : '/entrar';
  return reply.code(302).header('Cache-Control', 'no-store').header('Location', location).send();
}

function forbidden(req: FastifyRequest, reply: FastifyReply, message: string): FastifyReply {
  return sendHtml(
    reply,
    403,
    layout({ title: message, user: req.currentUser, body: html`<h1>${message}</h1>` }),
  );
}

export async function requireUser(req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | void> {
  if (!req.currentUser) return loginRedirect(req, reply);
}

export async function requireOrganizer(req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | void> {
  if (!req.currentUser) return loginRedirect(req, reply);
  if (req.currentUser.role !== 'organizer') return forbidden(req, reply, TEXT.organizerOnly);
}

export async function requireParticipant(req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | void> {
  if (!req.currentUser) return loginRedirect(req, reply);
  if (req.currentUser.role !== 'participant') return forbidden(req, reply, PARTICIPANT_ONLY);
}
