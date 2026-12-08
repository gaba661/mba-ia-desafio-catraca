// CLI de fixtures consumida pelos contratos de F03 a F06:
//   event [--organizer <email>] --capacity N --price-cents N --status draft|published|cancelled
//         [--name <texto>] [--venue <texto>] [--starts-at <ISO com offset>]
//   cancel-event <eventId>
// A última linha do stdout é sempre um JSON (sucesso) ; erros de argumento vão para stderr, código ≠ 0.
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { EVENT_STATUSES, events, users } from '../db/schema.js';
import { parseIsoWithOffset, toIsoOffset } from '../domain/dates.js';
import { newId } from '../domain/ids.js';
import { cancelEvent } from '../sales/cancel.js';

export type FixtureResult = { code: number; stdout: string; stderr: string };
type EventStatus = (typeof EVENT_STATUSES)[number];

const USAGE = [
  'uso:',
  '  fixture event [--organizer <email>] --capacity <N> --price-cents <N> --status draft|published|cancelled',
  '                [--name <texto>] [--venue <texto>] [--starts-at <ISO com offset, ex. 2026-12-15T21:00:00-03:00>]',
  '  fixture cancel-event <eventId>',
].join('\n');

const EVENT_FLAGS = ['organizer', 'capacity', 'price-cents', 'status', 'name', 'venue', 'starts-at'];
export const DEFAULT_ORGANIZER = 'org.a@catraca.test';

const argError = (msg: string): FixtureResult => ({ code: 2, stdout: '', stderr: `fixture: ${msg}\n${USAGE}` });

function parseFlags(argv: string[]): { flags: Record<string, string>; pos: string[]; error?: string } {
  const flags: Record<string, string> = {};
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) {
      pos.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    const key = a.slice(2, eq >= 0 ? eq : undefined);
    if (!EVENT_FLAGS.includes(key)) return { flags, pos, error: `opção desconhecida: --${key}` };
    if (eq >= 0) flags[key] = a.slice(eq + 1);
    else {
      const v = argv[i + 1];
      if (v === undefined) return { flags, pos, error: `--${key} exige um valor` };
      flags[key] = v;
      i++;
    }
  }
  return { flags, pos };
}

function positiveInt(v: string | undefined): number | null {
  if (v === undefined || !/^\d+$/.test(v.trim())) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= 1 && n <= 2_147_483_647 ? n : null;
}

function defaultStartsAt(nowMs: number): Date {
  const d = new Date(nowMs + 7 * 24 * 3600_000);
  d.setUTCMinutes(0, 0, 0); // hora cheia (offset -03:00 é de horas inteiras)
  return d;
}

async function dbNow(db: Db): Promise<number> {
  const r = await db.execute<{ now: string | Date }>(sql`select now() as now`);
  return new Date(r.rows[0]!.now).getTime();
}

async function createEvent(db: Db, argv: string[]): Promise<FixtureResult> {
  const { flags, pos, error } = parseFlags(argv);
  if (error) return argError(error);
  if (pos.length) return argError(`argumento inesperado: ${pos.join(' ')}`);

  const capacity = positiveInt(flags.capacity);
  if (capacity === null) return argError('--capacity deve ser inteiro >= 1');
  const priceCents = positiveInt(flags['price-cents']);
  if (priceCents === null) return argError('--price-cents deve ser inteiro > 0');
  const status = flags.status as EventStatus | undefined;
  if (!status || !EVENT_STATUSES.includes(status)) return argError(`--status deve ser um de: ${EVENT_STATUSES.join(', ')}`);
  const name = flags.name ?? `Fixture ${newId('evt').slice(4, 12)}`;
  const venue = flags.venue ?? 'Local de teste';
  if (!name.trim()) return argError('--name vazio');
  if (!venue.trim()) return argError('--venue vazio');

  const now = await dbNow(db);
  let startsAt = defaultStartsAt(now);
  if (flags['starts-at'] !== undefined) {
    const d = parseIsoWithOffset(flags['starts-at']);
    if (!d) return argError('--starts-at inválido (use ISO com offset, ex. 2026-12-15T21:00:00-03:00)');
    if (d.getTime() <= now) return argError('--starts-at precisa estar no futuro');
    startsAt = d;
  }

  const organizerEmail = (flags.organizer ?? DEFAULT_ORGANIZER).trim().toLowerCase();
  const [org] = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.email, organizerEmail));
  if (!org) return { code: 1, stdout: '', stderr: `fixture: organizador não encontrado: ${organizerEmail}` };
  if (org.role !== 'organizer') return { code: 1, stdout: '', stderr: `fixture: ${organizerEmail} não é organizador` };

  const id = newId('evt');
  await db.insert(events).values({
    id,
    organizerId: org.id,
    name,
    venue,
    startsAt,
    capacity,
    priceCents,
    status,
    occupied: 0,
    publishedAt: status === 'draft' ? null : sql`now()`,
    cancelledAt: status === 'cancelled' ? sql`now()` : null,
  });
  const out = { id, organizerEmail, name, venue, startsAt: toIsoOffset(startsAt), capacity, priceCents, status };
  return { code: 0, stdout: JSON.stringify(out), stderr: '' };
}

async function cancelEventCmd(db: Db, argv: string[]): Promise<FixtureResult> {
  if (argv.length !== 1 || argv[0]!.startsWith('--')) return argError('cancel-event exige exatamente um <eventId>');
  const id = argv[0]!;
  const find = async () => (await db.select({ status: events.status }).from(events).where(eq(events.id, id)))[0];
  if (!(await find())) {
    return { code: 1, stdout: JSON.stringify({ error: 'event_not_found' }), stderr: `fixture: evento não encontrado: ${id}` };
  }
  const changed = await cancelEvent(db, id);
  const after = await find();
  return { code: 0, stdout: JSON.stringify({ id, status: after?.status, changed }), stderr: '' };
}

export async function runFixture(db: Db, argv: string[]): Promise<FixtureResult> {
  const [cmd, ...rest] = argv;
  if (cmd === 'event') return createEvent(db, rest);
  if (cmd === 'cancel-event') return cancelEventCmd(db, rest);
  return argError(cmd ? `subcomando desconhecido: ${cmd}` : 'informe um subcomando');
}
