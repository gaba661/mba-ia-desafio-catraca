// Regras puras do formulário de evento (R01, R03): validação, rótulos de status e valores de edição.
// Sem I/O: o "agora" vem do banco (now()) passado por quem chama.
import { isFuture, parseLocalDateTime, toDatetimeLocal } from './dates.js';
import { parseReais } from './money.js';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export type EventFormInput = {
  name?: unknown; startsAt?: unknown; venue?: unknown; capacity?: unknown; price?: unknown;
};

export type EventFormValue = { name: string; venue: string; startsAt: Date; capacity: number; priceCents: number };

export type EventFormField = 'name' | 'startsAt' | 'venue' | 'capacity' | 'price';
export type EventFormValues = Record<EventFormField, string>;
export const EVENT_FORM_FIELDS: readonly EventFormField[] = ['name', 'startsAt', 'venue', 'capacity', 'price'];

export const EVENT_FORM_TEXT = {
  nameRequired: 'Informe o nome do evento',
  venueRequired: 'Informe o local',
  startsAtInvalid: 'Informe data e hora válidas',
  startsAtPast: 'A data de início precisa estar no futuro',
  capacityInvalid: 'Lotação deve ser um número inteiro maior ou igual a 1',
  priceInvalid: 'Preço deve ser um valor em reais maior que zero',
  cancelledNoEdit: 'Este evento foi cancelado e não pode mais ser editado nem publicado.',
  draftNoCancel: 'Só evento publicado pode ser cancelado',
} as const;

/** Status do evento na interface. Nunca "Evento cancelado" (literal reservado ao check-in, R10). */
export const EVENT_STATUS_LABEL: Readonly<Record<EventStatus, string>> = {
  draft: 'rascunho',
  published: 'publicado',
  cancelled: 'cancelado',
};

export const MAX_CAPACITY = 1_000_000;
const TEXT_MAX = 200;

/** Lotação: só dígitos, 1 a 1.000.000; senão null. */
export function parseCapacity(s: string): number | null {
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= MAX_CAPACITY ? n : null;
}

/** Valor bruto de um campo: string como veio; qualquer outra coisa (ausente, lista) vira ''. */
export function rawField(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/** Os cinco campos exatamente como vieram (para devolver no formulário de erro). */
export function rawFormValues(input: EventFormInput): EventFormValues {
  return {
    name: rawField(input.name),
    startsAt: rawField(input.startsAt),
    venue: rawField(input.venue),
    capacity: rawField(input.capacity),
    price: rawField(input.price),
  };
}

/** Valida o formulário inteiro; junta um erro por campo inválido. */
export function validateEventForm(
  input: EventFormInput,
  now: Date,
): { ok: true; value: EventFormValue } | { ok: false; errors: string[] } {
  const raw = rawFormValues(input);
  const errors: string[] = [];

  const name = raw.name.trim();
  if (name.length < 1 || name.length > TEXT_MAX) errors.push(EVENT_FORM_TEXT.nameRequired);

  const startsAt = parseLocalDateTime(raw.startsAt.trim());
  if (!startsAt) errors.push(EVENT_FORM_TEXT.startsAtInvalid);
  else if (!isFuture(startsAt, now)) errors.push(EVENT_FORM_TEXT.startsAtPast);

  const venue = raw.venue.trim();
  if (venue.length < 1 || venue.length > TEXT_MAX) errors.push(EVENT_FORM_TEXT.venueRequired);

  const capacity = parseCapacity(raw.capacity.trim());
  if (capacity === null) errors.push(EVENT_FORM_TEXT.capacityInvalid);

  const priceCents = parseReais(raw.price);
  if (priceCents === null) errors.push(EVENT_FORM_TEXT.priceInvalid);

  if (errors.length > 0 || !startsAt || capacity === null || priceCents === null) return { ok: false, errors };
  return { ok: true, value: { name, venue, startsAt, capacity, priceCents } };
}

/** Centavos → "1500,00" (sem R$ nem milhar, para o parseReais aceitar de volta). */
export function centsToReaisInput(cents: number): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}

/** Valores do formulário de edição a partir do evento gravado ("150,00", "2027-01-15T21:00"). */
export function formValuesOf(event: {
  name: string; venue: string; startsAt: Date; capacity: number; priceCents: number;
}): EventFormValues {
  return {
    name: event.name,
    startsAt: toDatetimeLocal(event.startsAt),
    venue: event.venue,
    capacity: String(event.capacity),
    price: centsToReaisInput(event.priceCents),
  };
}
