import { describe, expect, test } from 'vitest';
import {
  centsToReaisInput, EVENT_FORM_TEXT, EVENT_STATUS_LABEL, formValuesOf, parseCapacity, rawFormValues,
  validateEventForm,
} from '../../src/domain/event-rules.js';
import { parseLocalDateTime } from '../../src/domain/dates.js';
import { parseReais } from '../../src/domain/money.js';

const NOW = new Date('2026-12-08T12:00:00-03:00');
const valid = { name: 'Show', startsAt: '2027-01-15T21:00', venue: 'Bar', capacity: '2', price: '100,00' };

function errorsOf(over: Record<string, unknown>): string[] {
  const r = validateEventForm({ ...valid, ...over }, NOW);
  return r.ok ? [] : r.errors;
}

describe('validateEventForm', () => {
  test.each(['100', '100,00', '100.00'])('preço %s → 10000 centavos', (price) => {
    const r = validateEventForm({ ...valid, price }, NOW);
    expect(r).toEqual({
      ok: true,
      value: { name: 'Show', venue: 'Bar', startsAt: new Date('2027-01-16T00:00:00Z'), capacity: 2, priceCents: 10000 },
    });
  });

  test('mínimos aceitos: lotação 1, preço 0,01; trim em nome e local', () => {
    const r = validateEventForm({ ...valid, name: '  Show  ', venue: ' Bar ', capacity: '1', price: '0,01' }, NOW);
    expect(r.ok && r.value).toMatchObject({ name: 'Show', venue: 'Bar', capacity: 1, priceCents: 1 });
  });

  test('data: passada, agora e um minuto depois', () => {
    expect(errorsOf({ startsAt: '2026-12-07T21:00' })).toEqual([EVENT_FORM_TEXT.startsAtPast]);
    expect(errorsOf({ startsAt: '2026-12-08T12:00' })).toEqual([EVENT_FORM_TEXT.startsAtPast]);
    expect(errorsOf({ startsAt: '2026-12-08T12:01' })).toEqual([]);
  });

  test.each(['', '   ', 'amanhã', '2027-02-30T21:00', '15/01/2027 21:00'])('data inválida %j', (startsAt) => {
    expect(errorsOf({ startsAt })).toEqual([EVENT_FORM_TEXT.startsAtInvalid]);
  });

  test.each(['0', '-1', '1.5', 'abc', '', '1000001', ' '])('lotação %j rejeitada', (capacity) => {
    expect(errorsOf({ capacity })).toEqual([EVENT_FORM_TEXT.capacityInvalid]);
  });

  test.each(['0', '0,00', '-10', 'abc', '10,999', ''])('preço %j rejeitado', (price) => {
    expect(errorsOf({ price })).toEqual([EVENT_FORM_TEXT.priceInvalid]);
  });

  test('nome e local vazios ou só espaços; acima de 200 caracteres', () => {
    expect(errorsOf({ name: '' })).toEqual([EVENT_FORM_TEXT.nameRequired]);
    expect(errorsOf({ name: '   ' })).toEqual([EVENT_FORM_TEXT.nameRequired]);
    expect(errorsOf({ venue: '' })).toEqual([EVENT_FORM_TEXT.venueRequired]);
    expect(errorsOf({ name: 'x'.repeat(201) })).toEqual([EVENT_FORM_TEXT.nameRequired]);
    expect(errorsOf({ name: 'x'.repeat(200) })).toEqual([]);
  });

  test('campos ausentes ou que não são texto viram vazios; todos os erros juntos', () => {
    expect(validateEventForm({ name: ['a', 'b'] }, NOW)).toEqual({
      ok: false,
      errors: [
        EVENT_FORM_TEXT.nameRequired, EVENT_FORM_TEXT.startsAtInvalid, EVENT_FORM_TEXT.venueRequired,
        EVENT_FORM_TEXT.capacityInvalid, EVENT_FORM_TEXT.priceInvalid,
      ],
    });
  });
});

describe('parseCapacity', () => {
  test('limites', () => {
    expect(parseCapacity('1')).toBe(1);
    expect(parseCapacity('1000000')).toBe(1_000_000);
    expect(parseCapacity('1000001')).toBeNull();
    expect(parseCapacity('99999999999999999999')).toBeNull();
    expect(parseCapacity('1e3')).toBeNull();
  });
});

describe('valores do formulário', () => {
  test('rawFormValues devolve exatamente o que veio', () => {
    expect(rawFormValues({ name: '   ', capacity: '1.5', price: 3 as unknown })).toEqual({
      name: '   ', startsAt: '', venue: '', capacity: '1.5', price: '',
    });
  });

  test('formValuesOf: preço sem R$ e data em datetime-local de São Paulo', () => {
    const v = formValuesOf({
      name: 'Show', venue: 'Bar', startsAt: new Date('2027-01-16T00:00:00Z'), capacity: 3, priceCents: 15000,
    });
    expect(v).toEqual({ name: 'Show', startsAt: '2027-01-15T21:00', venue: 'Bar', capacity: '3', price: '150,00' });
  });

  test('preço de edição volta pelo parseReais (sem separador de milhar)', () => {
    for (const cents of [1, 1234, 15000, 123456, 99999999]) {
      expect(parseReais(centsToReaisInput(cents))).toBe(cents);
    }
    expect(centsToReaisInput(150000)).toBe('1500,00');
  });

  test('ida e volta da data pelo formulário', () => {
    const d = parseLocalDateTime('2027-03-01T08:05')!;
    expect(formValuesOf({ name: 'a', venue: 'b', startsAt: d, capacity: 1, priceCents: 1 }).startsAt).toBe('2027-03-01T08:05');
  });
});

describe('rótulos de status', () => {
  test('minúsculas, sem o literal reservado do check-in', () => {
    expect(EVENT_STATUS_LABEL).toEqual({ draft: 'rascunho', published: 'publicado', cancelled: 'cancelado' });
    expect(Object.values(EVENT_FORM_TEXT).join(' ')).not.toContain('Evento cancelado');
  });
});
