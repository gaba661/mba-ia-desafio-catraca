// Marcação da vitrine (F05): card do evento e bloco de compra.
import { describe, expect, test } from 'vitest';
import { SOLD_OUT } from '../../src/domain/messages.js';
import { buyBlockHtml, eventCardHtml } from '../../src/http/routes/storefront.js';
import type { OnSaleEvent } from '../../src/sales/availability.js';

const ev = (over: Partial<OnSaleEvent> = {}): OnSaleEvent => ({
  id: 'evt_abcdefghijkl',
  name: 'Jazz no Porão',
  venue: 'Porão',
  // 05/12/2026 21:00 em São Paulo (-03:00)
  startsAt: new Date('2026-12-06T00:00:00Z'),
  priceCents: 12345,
  capacity: 3,
  occupied: 1,
  availableSeats: 2,
  ...over,
});

describe('eventCardHtml', () => {
  test('com vagas: li.evento que começa pelo link do nome, com data, local, preço e vagas', () => {
    const h = eventCardHtml(ev()).value;
    expect(h.startsWith('<li class="evento">')).toBe(true);
    const link = '<a href="/eventos/evt_abcdefghijkl">Jazz no Porão</a>';
    expect(h).toContain(link);
    expect(h.indexOf(link)).toBeLessThan(h.indexOf('<dl'));
    expect(h.match(/href=/g)).toHaveLength(1);
    expect(h).toContain('<dd>05/12/2026 21:00</dd>');
    expect(h).toContain('<dd>Porão</dd>');
    expect(h).toContain('<dd>R$ 123,45</dd>');
    expect(h).toContain('<dt>Vagas disponíveis</dt><dd>2</dd>');
    expect(h).not.toContain(SOLD_OUT);
    expect(h).not.toContain(' ');
  });

  test('sem vagas: continua listado, com Ingressos esgotados', () => {
    const h = eventCardHtml(ev({ occupied: 3, availableSeats: 0 })).value;
    expect(h).toContain('Jazz no Porão');
    expect(h).toContain('<dt>Vagas disponíveis</dt><dd>0</dd>');
    expect(h).toContain(`<p class="esgotado">${SOLD_OUT}</p>`);
  });

  test('escapa nome e local', () => {
    const h = eventCardHtml(ev({ name: '<script>x</script>', venue: 'A & B' })).value;
    expect(h).not.toContain('<script>');
    expect(h).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(h).toContain('A &amp; B');
  });
});

describe('buyBlockHtml', () => {
  test('com vaga: formulário com action e campo cardNumber, sem esgotado', () => {
    const h = buyBlockHtml(ev()).value;
    expect(h).toContain('<form method="post" action="/eventos/evt_abcdefghijkl/comprar">');
    expect(h).toContain('name="cardNumber"');
    expect(h).toContain('<button type="submit">Comprar</button>');
    expect(h).not.toContain(SOLD_OUT);
    expect(h).not.toContain('class="erro"');
  });

  test('sem vaga ou soldOut: Ingressos esgotados no lugar do formulário', () => {
    for (const h of [buyBlockHtml(ev({ availableSeats: 0, occupied: 3 })).value, buyBlockHtml(ev(), { soldOut: true }).value]) {
      expect(h).toContain(`<p class="esgotado">${SOLD_OUT}</p>`);
      expect(h).not.toContain('<form');
      expect(h).not.toContain('cardNumber');
    }
  });

  test('com erro: mensagem antes do formulário vazio', () => {
    const h = buyBlockHtml(ev(), { error: 'Cartão inválido' }).value;
    expect(h).toContain('<p class="erro">Cartão inválido</p>');
    expect(h.indexOf('class="erro"')).toBeLessThan(h.indexOf('<form'));
    expect(h).not.toMatch(/name="cardNumber"[^>]*value=/);
  });
});
