import { describe, expect, test } from 'vitest';
import {
  ACCOUNT_TEXT, defaultDestination, normalizeEmail, safeNext, validateSignup,
} from '../../src/domain/account.js';

describe('normalizeEmail', () => {
  test('tira espaços e passa para minúsculas', () => {
    expect(normalizeEmail('  Ana.X@Exemplo.TEST ')).toBe('ana.x@exemplo.test');
  });
  test('não-string vira vazio', () => {
    expect(normalizeEmail(undefined)).toBe('');
    expect(normalizeEmail(null)).toBe('');
    expect(normalizeEmail(42)).toBe('');
    expect(normalizeEmail(['a@b.co'])).toBe('');
  });
});

describe('validateSignup', () => {
  const ok = { name: ' Ana ', email: ' Ana@Exemplo.TEST ', password: 'senha123' };

  test('válido com senha de exatamente 8 caracteres; normaliza nome e e-mail', () => {
    expect(validateSignup(ok)).toEqual({
      ok: true,
      value: { name: 'Ana', email: 'ana@exemplo.test', password: 'senha123' },
    });
  });

  test('senha não sofre trim (8 com espaços conta)', () => {
    const r = validateSignup({ ...ok, password: ' senha1 ' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.password).toBe(' senha1 ');
  });

  test('senha conta code points (emoji = 1)', () => {
    expect(validateSignup({ ...ok, password: '😀😀😀😀😀😀😀' }).ok).toBe(false);
    expect(validateSignup({ ...ok, password: '😀😀😀😀😀😀😀😀' }).ok).toBe(true);
  });

  test.each([
    ['1234567', ACCOUNT_TEXT.shortPassword],
    ['', ACCOUNT_TEXT.shortPassword],
    ['a'.repeat(201), ACCOUNT_TEXT.longPassword],
  ])('senha %j rejeitada', (password, msg) => {
    const r = validateSignup({ ...ok, password });
    expect(r).toEqual({ ok: false, errors: [msg], values: { name: 'Ana', email: 'ana@exemplo.test' } });
  });

  test('senha de 200 caracteres aceita', () => {
    expect(validateSignup({ ...ok, password: 'a'.repeat(200) }).ok).toBe(true);
  });

  test.each(['', '   ', undefined])('nome %j rejeitado', (name) => {
    const r = validateSignup({ ...ok, name });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual([ACCOUNT_TEXT.nameRequired]);
  });

  test('nome com mais de 100 caracteres rejeitado', () => {
    const r = validateSignup({ ...ok, name: 'a'.repeat(101) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual([ACCOUNT_TEXT.nameTooLong]);
  });

  test.each(['ana', 'ana@', 'ana exemplo@x.test', '@exemplo.test', 'ana@@x.test', 'ana@exemplo', ''])(
    'e-mail %j rejeitado',
    (email) => {
      const r = validateSignup({ ...ok, email });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors).toEqual([ACCOUNT_TEXT.invalidEmail]);
    },
  );

  test('todos os erros juntos, na ordem nome, e-mail, senha', () => {
    const r = validateSignup({ name: ' ', email: 'x', password: '1' });
    expect(r).toEqual({
      ok: false,
      errors: [ACCOUNT_TEXT.nameRequired, ACCOUNT_TEXT.invalidEmail, ACCOUNT_TEXT.shortPassword],
      values: { name: '', email: 'x' },
    });
  });

  test('chave role não muda o resultado nem aparece no value', () => {
    const r = validateSignup({ ...ok, role: 'organizer', papel: 'organizador', isOrganizer: true });
    expect(r).toEqual(validateSignup(ok));
    if (r.ok) expect(Object.keys(r.value).sort()).toEqual(['email', 'name', 'password']);
  });

  test('corpo ausente ou não-objeto não quebra', () => {
    expect(validateSignup(undefined).ok).toBe(false);
    expect(validateSignup('texto').ok).toBe(false);
  });
});

describe('safeNext', () => {
  test.each(['/organizador', '/?x=1', '/', '/organizador?x=1'])('%j aceito', (v) => {
    expect(safeNext(v)).toBe(v);
  });
  test.each([
    '//exemplo.com', '/\\exemplo.com', 'https://exemplo.com', 'javascript:alert(1)', 'organizador', '',
    '/a\nb', '/a\tb', `/${'a'.repeat(512)}`, undefined, 42,
  ])('%j recusado', (v) => {
    expect(safeNext(v)).toBeNull();
  });
  test('512 caracteres aceito', () => {
    const v = `/${'a'.repeat(511)}`;
    expect(safeNext(v)).toBe(v);
  });
});

describe('defaultDestination', () => {
  test('organizador → /organizador; participante → /', () => {
    expect(defaultDestination('organizer')).toBe('/organizador');
    expect(defaultDestination('participant')).toBe('/');
  });
});
