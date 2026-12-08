// Regras puras de conta (F02): normalização de e-mail, validação do cadastro, next seguro e destino padrão.
import { z } from 'zod';

/** Mensagens do cadastro (não são textos do brief; ficam aqui para não disputar messages.ts). */
export const ACCOUNT_TEXT = {
  nameRequired: 'Informe o nome',
  nameTooLong: 'O nome pode ter no máximo 100 caracteres',
  invalidEmail: 'E-mail inválido',
  shortPassword: 'A senha precisa ter pelo menos 8 caracteres',
  longPassword: 'A senha pode ter no máximo 200 caracteres',
  emailTaken: 'E-mail já cadastrado',
} as const;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;
export const NAME_MAX = 100;
export const NEXT_MAX = 512;

export type Role = 'participant' | 'organizer';

function str(raw: unknown): string {
  return typeof raw === 'string' ? raw : '';
}

/** trim + minúsculas; qualquer não-string vira ''. */
export function normalizeEmail(raw: unknown): string {
  return str(raw).trim().toLowerCase();
}

const emailSchema = z.email();

export function isValidEmail(email: string): boolean {
  return emailSchema.safeParse(email).success;
}

export type SignupInput = { name: string; email: string; password: string };
export type SignupResult =
  | { ok: true; value: SignupInput }
  | { ok: false; errors: string[]; values: { name: string; email: string } };

/** Lê só name, email e password; qualquer outra chave (role, papel…) é ignorada. */
export function validateSignup(body: unknown): SignupResult {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const name = str(b.name).trim();
  const email = normalizeEmail(b.email);
  const password = str(b.password);
  const errors: string[] = [];
  if (name.length === 0) errors.push(ACCOUNT_TEXT.nameRequired);
  else if ([...name].length > NAME_MAX) errors.push(ACCOUNT_TEXT.nameTooLong);
  if (!isValidEmail(email)) errors.push(ACCOUNT_TEXT.invalidEmail);
  const len = [...password].length;
  if (len < PASSWORD_MIN) errors.push(ACCOUNT_TEXT.shortPassword);
  else if (len > PASSWORD_MAX) errors.push(ACCOUNT_TEXT.longPassword);
  if (errors.length > 0) return { ok: false, errors, values: { name, email } };
  return { ok: true, value: { name, email, password } };
}

/**
 * Caminho interno seguro para redirecionar depois do login, ou null.
 * Aceita só "/…", sem "//" nem "/\" no começo, sem caracteres de controle, até 512 caracteres.
 */
export function safeNext(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length === 0 || raw.length > NEXT_MAX) return null;
  if (!raw.startsWith('/')) return null;
  if (raw.startsWith('//') || raw.startsWith('/\\')) return null;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return null;
  }
  return raw;
}

export function defaultDestination(role: Role): '/organizador' | '/' {
  return role === 'organizer' ? '/organizador' : '/';
}
