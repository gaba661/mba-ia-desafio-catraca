// Datas em America/Sao_Paulo, fixo em -03:00 (sem horário de verão). Relógio de regra: now() do banco;
// aqui só conversões puras.

export const TIME_ZONE = 'America/Sao_Paulo';
const OFFSET_MIN = -180;
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** "2026-12-15T21:00" (datetime-local) interpretado em -03:00; null se inválido. */
export function parseLocalDateTime(input: string): Date | null {
  const m = LOCAL_RE.exec(input.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((x) => (x === undefined ? 0 : Number(x))) as number[];
  const wall = new Date(Date.UTC(y!, mo! - 1, d!, h!, mi!, s!));
  if (
    wall.getUTCFullYear() !== y || wall.getUTCMonth() !== mo! - 1 || wall.getUTCDate() !== d ||
    wall.getUTCHours() !== h || wall.getUTCMinutes() !== mi
  ) return null;
  return new Date(wall.getTime() - OFFSET_MIN * 60_000);
}

function wallClock(date: Date): Date {
  return new Date(date.getTime() + OFFSET_MIN * 60_000);
}

/** Date → "2026-12-15T21:00:00-03:00". */
export function toIsoOffset(date: Date): string {
  const w = wallClock(date);
  return `${w.getUTCFullYear()}-${pad(w.getUTCMonth() + 1)}-${pad(w.getUTCDate())}` +
    `T${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}:${pad(w.getUTCSeconds())}-03:00`;
}

/** Date → "2026-12-15T21:00" (valor de input datetime-local). */
export function toDatetimeLocal(date: Date): string {
  return toIsoOffset(date).slice(0, 16);
}

const fmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Date → "15/12/2026 21:00". */
export function formatDateTime(date: Date): string {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

export function isFuture(date: Date, now: Date = new Date()): boolean {
  return date.getTime() > now.getTime();
}

/** Aceita ISO com offset explícito ("2026-12-15T21:00:00-03:00" ou "Z"); null se inválido. */
export function parseIsoWithOffset(input: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(input.trim())) return null;
  const d = new Date(input.trim());
  return Number.isNaN(d.getTime()) ? null : d;
}
