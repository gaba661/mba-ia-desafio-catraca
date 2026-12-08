import { describe, expect, test } from 'vitest';
import { layout, navFor } from '../../src/http/layout.js';

const has = (h: string, s: string) => h.includes(s);

describe('navFor', () => {
  test('visitante: Entrar e Criar conta; sem Sair, organizador nem meus ingressos', () => {
    const h = navFor(null).value;
    expect(has(h, 'href="/entrar"')).toBe(true);
    expect(has(h, 'href="/cadastro"')).toBe(true);
    expect(has(h, 'action="/sair"')).toBe(false);
    expect(has(h, 'href="/organizador"')).toBe(false);
    expect(has(h, 'href="/meus-ingressos"')).toBe(false);
    expect(navFor(undefined).value).toBe(h);
  });

  test('participante: nome, Meus ingressos e Sair; sem organizador, entrar, cadastro', () => {
    const h = navFor({ name: 'Participante', role: 'participant' }).value;
    expect(has(h, 'Participante')).toBe(true);
    expect(has(h, 'href="/meus-ingressos"')).toBe(true);
    expect(has(h, '<form method="post" action="/sair">')).toBe(true);
    expect(has(h, 'href="/organizador"')).toBe(false);
    expect(has(h, 'href="/entrar"')).toBe(false);
    expect(has(h, 'href="/cadastro"')).toBe(false);
  });

  test('organizador: nome, Meus eventos e Sair; sem meus ingressos, entrar, cadastro', () => {
    const h = navFor({ name: 'Organizador A', role: 'organizer' }).value;
    expect(has(h, 'Organizador A')).toBe(true);
    expect(has(h, 'href="/organizador"')).toBe(true);
    expect(has(h, 'action="/sair"')).toBe(true);
    expect(has(h, 'href="/meus-ingressos"')).toBe(false);
    expect(has(h, 'href="/entrar"')).toBe(false);
    expect(has(h, 'href="/cadastro"')).toBe(false);
  });

  test('nome com <script> sai escapado', () => {
    const h = navFor({ name: '<script>x</script>', role: 'participant' }).value;
    expect(h).not.toContain('<script>');
    expect(h).toContain('&lt;script&gt;');
  });
});

describe('layout', () => {
  test('sem nav usa navFor(user), dentro de um único <nav>', () => {
    const h = layout({ title: 'T', body: 'b', user: { name: 'Org', role: 'organizer' } }).value;
    expect(h.match(/<nav>/g)).toHaveLength(1);
    expect(h).toContain('href="/organizador"');
  });
  test('nav explícito prevalece', () => {
    const h = layout({ title: 'T', body: 'b', nav: 'x' }).value;
    expect(h).toContain('<nav>x</nav>');
  });
});
