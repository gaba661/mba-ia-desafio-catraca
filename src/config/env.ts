// Único lugar do código que lê process.env (regra de lint no resto de src/ e tests/).
import { z } from 'zod';

const bool = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => ['true', 'false', '1', '0', 'yes', 'no', ''].includes(v), 'use true/false')
  .transform((v) => !['false', '0', 'no'].includes(v));

const schema = z.object({
  DATABASE_URL: z.string().min(1, 'obrigatória'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  GATEWAY_DELAY_SCALE: z.coerce.number().positive().default(1),
  WORKER_ENABLED: bool.default(true),
  SCRYPT_N: z.coerce
    .number()
    .int()
    .min(1024)
    .refine((n) => (n & (n - 1)) === 0, 'potência de 2')
    .default(16384),
  NODE_ENV: z.string().default('development'),
});

export type Env = z.infer<typeof schema>;

export class EnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(`variáveis de ambiente inválidas: ${issues.join('; ')}`);
    this.name = 'EnvError';
  }
}

/** Valida as variáveis; lança EnvError listando todas as inválidas. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ''));
  const r = schema.safeParse(cleaned);
  if (!r.success) {
    throw new EnvError(r.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`));
  }
  return r.data;
}

/** Para entradas de processo: valida ou encerra com código 1. */
export function loadEnvOrExit(): Env {
  try {
    return loadEnv();
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    process.exit(1);
  }
}
