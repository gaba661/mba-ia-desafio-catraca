import { describe, expect, test } from 'vitest';
import { escapeHtml, html, raw } from '../../src/http/html.js';
import { layout } from '../../src/http/layout.js';

describe('html', () => {
  test('escapa & < > " \' em toda interpolação', () => {
    expect(html`<p>${'<script>alert("x")&\'</script>'}</p>`.value).toBe(
      '<p>&lt;script&gt;alert(&quot;x&quot;)&amp;&#39;&lt;/script&gt;</p>',
    );
    expect(escapeHtml('a&b')).toBe('a&amp;b');
  });

  test('aninhamento não escapa de novo', () => {
    const inner = html`<b>${'a&b'}</b>`;
    expect(html`<p>${inner}</p>`.value).toBe('<p><b>a&amp;b</b></p>');
  });

  test('raw() não escapa', () => {
    expect(html`${raw('<i>x</i>')}`.value).toBe('<i>x</i>');
  });

  test('arrays concatenados; null, undefined e false viram vazio; números viram texto', () => {
    const items = ['<a>', 'b'].map((x) => html`<li>${x}</li>`);
    expect(html`<ul>${items}</ul>`.value).toBe('<ul><li>&lt;a&gt;</li><li>b</li></ul>');
    expect(html`${null}${undefined}${false}${0}`.value).toBe('0');
  });

  test('layout: documento completo com título e marca', () => {
    const page = layout({ title: 'Vitrine <1>', body: html`<p>oi</p>` }).value;
    expect(page.startsWith('<!doctype html>')).toBe(true);
    expect(page).toContain('<html lang="pt-BR">');
    expect(page).toContain('<meta charset="utf-8">');
    expect(page).toContain('<title>Vitrine &lt;1&gt; — Catraca</title>');
    expect(page).toContain('<a class="brand" href="/">Catraca</a>');
    // F02: sem user, o layout mostra a navegação de visitante.
    expect(page).toContain('<nav><a href="/entrar">Entrar</a><a href="/cadastro">Criar conta</a></nav>');
    expect(page).not.toContain('text-transform');
  });
});
