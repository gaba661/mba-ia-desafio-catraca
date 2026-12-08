// Cadastro de participante, login e logout (F02). O papel nunca vem do corpo: cadastro cria sempre participant.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Env } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import {
  ACCOUNT_TEXT, defaultDestination, normalizeEmail, safeNext, validateSignup,
} from '../../domain/account.js';
import { TEXT } from '../../domain/messages.js';
import { hashPassword, verifyPassword } from '../../domain/password.js';
import { html, sendHtml, type SafeHtml } from '../html.js';
import { layout } from '../layout.js';
import {
  clearSessionCookie, createParticipant, createSession, deleteSession, findUserForLogin, sessionToken,
  setSessionCookie,
} from '../session.js';

type FormState = { next: string | null; errors?: readonly string[]; name?: string; email?: string };

function field(body: unknown, key: string): unknown {
  return body && typeof body === 'object' ? (body as Record<string, unknown>)[key] : undefined;
}

function queryNext(req: FastifyRequest): string | null {
  return safeNext(field(req.query, 'next'));
}

function errorsHtml(errors: readonly string[] | undefined): SafeHtml {
  return html`${(errors ?? []).map((e) => html`<p class="erro">${e}</p>`)}`;
}

function nextInput(next: string | null): SafeHtml {
  return next ? html`<input type="hidden" name="next" value="${next}">` : html``;
}

function signupPage(req: FastifyRequest, s: FormState): SafeHtml {
  return layout({
    title: 'Criar conta',
    user: req.currentUser,
    body: html`<h1>Criar conta</h1>
${errorsHtml(s.errors)}
<form class="conta" method="post" action="/cadastro">
<label>Nome <input type="text" name="name" value="${s.name ?? ''}" required maxlength="100"></label>
<label>E-mail <input type="email" name="email" value="${s.email ?? ''}" required></label>
<label>Senha <input type="password" name="password" required minlength="8"></label>
${nextInput(s.next)}
<button type="submit">Criar conta</button>
</form>
<p>Já tem conta? <a href="${s.next ? `/entrar?next=${encodeURIComponent(s.next)}` : '/entrar'}">Entrar</a></p>`,
  });
}

function loginPage(req: FastifyRequest, s: FormState): SafeHtml {
  return layout({
    title: 'Entrar',
    user: req.currentUser,
    body: html`<h1>Entrar</h1>
${errorsHtml(s.errors)}
<form class="conta" method="post" action="/entrar">
<label>E-mail <input type="email" name="email" value="${s.email ?? ''}" required></label>
<label>Senha <input type="password" name="password" required></label>
${nextInput(s.next)}
<button type="submit">Entrar</button>
</form>
<p>Não tem conta? <a href="${s.next ? `/cadastro?next=${encodeURIComponent(s.next)}` : '/cadastro'}">Criar conta</a></p>`,
  });
}

/** Troca a sessão do navegador: apaga a anterior (se houver), cria a nova e redireciona. */
async function startSession(
  db: Db, req: FastifyRequest, reply: FastifyReply, userId: string, location: string,
): Promise<FastifyReply> {
  await deleteSession(db, sessionToken(req.cookies));
  const token = await createSession(db, userId);
  setSessionCookie(reply, token);
  return reply.code(302).header('Cache-Control', 'no-store').header('Location', location).send();
}

export async function authRoutes(app: FastifyInstance, { db, env }: { db: Db; env: Env }): Promise<void> {
  // Hash fictício: login com e-mail inexistente custa o mesmo scrypt que com senha errada.
  const dummyHash = await hashPassword('senha-ficticia-para-tempo-constante', env.SCRYPT_N);

  app.get('/cadastro', async (req, reply) => sendHtml(reply, 200, signupPage(req, { next: queryNext(req) })));

  app.post('/cadastro', async (req, reply) => {
    const next = safeNext(field(req.body, 'next'));
    const v = validateSignup(req.body);
    if (!v.ok) return sendHtml(reply, 422, signupPage(req, { next, errors: v.errors, ...v.values }));
    const passwordHash = await hashPassword(v.value.password, env.SCRYPT_N);
    const created = await createParticipant(db, { name: v.value.name, email: v.value.email, passwordHash });
    if (!created.ok) {
      return sendHtml(
        reply, 422,
        signupPage(req, { next, errors: [ACCOUNT_TEXT.emailTaken], name: v.value.name, email: v.value.email }),
      );
    }
    return startSession(db, req, reply, created.user.id, next ?? defaultDestination('participant'));
  });

  app.get('/entrar', async (req, reply) => sendHtml(reply, 200, loginPage(req, { next: queryNext(req) })));

  app.post('/entrar', async (req, reply) => {
    const next = safeNext(field(req.body, 'next'));
    const email = normalizeEmail(field(req.body, 'email'));
    const rawPassword = field(req.body, 'password');
    const password = typeof rawPassword === 'string' ? rawPassword : '';
    const user = email ? await findUserForLogin(db, email) : null;
    const ok = await verifyPassword(password, user?.passwordHash ?? dummyHash);
    if (!user || !ok || password === '') {
      return sendHtml(reply, 401, loginPage(req, { next, errors: [TEXT.invalidLogin], email }));
    }
    return startSession(db, req, reply, user.id, next ?? defaultDestination(user.role));
  });

  app.post('/sair', async (req, reply) => {
    await deleteSession(db, sessionToken(req.cookies));
    clearSessionCookie(reply);
    return reply.code(302).header('Cache-Control', 'no-store').header('Location', '/').send();
  });
}
