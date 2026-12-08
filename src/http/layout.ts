import { html, raw, type HtmlValue, type SafeHtml } from './html.js';

export type LayoutUser = { name: string; role: 'participant' | 'organizer' } | null | undefined;

// CSS mínimo; sem text-transform (rótulos do brief em minúsculas exatas).
const CSS = `
body{font-family:system-ui,sans-serif;margin:0;color:#1d1d1f;background:#fafafa}
header{display:flex;gap:1.5rem;align-items:center;padding:.75rem 1.5rem;background:#1d3557;color:#fff}
header a{color:#fff;text-decoration:none}
header .brand{font-weight:700;font-size:1.2rem}
nav{display:flex;gap:1rem;margin-left:auto;align-items:center}
nav form{margin:0}
main{max-width:960px;margin:1.5rem auto;padding:0 1.5rem}
table{border-collapse:collapse}td,th{padding:.35rem .75rem;border-bottom:1px solid #ddd;text-align:left}
.erro{color:#b00020}.ok{color:#1b5e20}
form.conta{display:flex;flex-direction:column;gap:.75rem;max-width:320px}
form.conta label{display:flex;flex-direction:column;gap:.25rem}
form.evento{display:flex;flex-direction:column;gap:.75rem;max-width:420px}
form.evento label{display:flex;flex-direction:column;gap:.25rem}
dl.evento{display:grid;grid-template-columns:max-content 1fr;gap:.25rem 1rem}
dl.evento dd{margin:0}
.painel dl{display:grid;grid-template-columns:max-content 1fr;gap:.25rem 1rem;align-items:baseline}
.painel dt{font-size:.85rem;color:#555}
.painel dd{margin:0;font-size:1.4rem;font-weight:600}
.status{padding:.1rem .5rem;border-radius:.75rem;background:#e0e0e0}
.status-published{background:#c8e6c9}.status-cancelled{background:#ffcdd2}
section.acoes{margin:1.5rem 0}
`;

const LOGOUT = html`<form method="post" action="/sair"><button type="submit">Sair</button></form>`;

/** Navegação conforme o papel (F02). Um único ponto define o que cada papel vê. */
export function navFor(user: LayoutUser): SafeHtml {
  if (!user) return html`<a href="/entrar">Entrar</a><a href="/cadastro">Criar conta</a>`;
  if (user.role === 'organizer') {
    return html`<span class="usuario">${user.name}</span><a href="/organizador">Meus eventos</a>${LOGOUT}`;
  }
  return html`<span class="usuario">${user.name}</span><a href="/meus-ingressos">Meus ingressos</a>${LOGOUT}`;
}

/**
 * Documento completo. Sem `nav`, a navegação vem de `navFor(user)`; quem renderiza página passa
 * `user: req.currentUser`.
 */
export function layout(opts: { title: string; body: HtmlValue; user?: LayoutUser; nav?: HtmlValue }): SafeHtml {
  const nav = opts.nav ?? navFor(opts.user);
  return html`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${opts.title} — Catraca</title>
<style>${raw(CSS)}</style>
</head>
<body>
<header><a class="brand" href="/">Catraca</a><nav>${nav}</nav></header>
<main>
${opts.body}
</main>
</body>
</html>
`;
}
