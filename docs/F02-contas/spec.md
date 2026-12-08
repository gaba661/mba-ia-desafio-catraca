# Spec: F02 Contas e sessão

- PRD: `docs/prd.md` (seção 4, F02; critérios AC-F02-01 a 06; CX-01) · Arquitetura: `docs/arquitetura.md`
  (seções 2, 3, 4.6, 4.9)
- Provê: cadastro de participante (`/cadastro`), login (`/entrar`), logout (`/sair`), sessão por cookie,
  `currentUser`, guards `requireParticipant` e `requireOrganizer`, navegação conforme o papel, entrada protegida
  da área de organizador (`/organizador`).
- Consome: F01 (tabelas `users` e `sessions`, contas da seed, layout).
- Regras: R13 (AC-F02-06: participante e visitante não acessam a área de organizador).
- CX atribuído à F02: CX-01 (F01→F02: as três contas da seed entram pelo login, inclusive depois de
  `npm run down` + `npm run up` e de rodar a seed de novo).

## 1. Visão técnica

A F02 acrescenta identidade ao app. Um hook global lê o cookie `catraca_session`, procura o sha256 do token
em `sessions` (não expirada) e expõe o usuário em `req.currentUser`. Em cima disso: páginas de cadastro
(sempre cria `participant`), login e logout; três guards (`requireUser`, `requireParticipant`,
`requireOrganizer`) que as features seguintes usam; navegação do layout conforme o papel; e a entrada
`/organizador`, protegida por `requireOrganizer`, com uma página "Meus eventos" vazia que a F04 completa.
Nenhuma migration: `users` e `sessions` já existem desde a F01.

## 2. Impacto na arquitetura

Arquivos novos:
- `src/domain/account.ts` (domain, puro) — normalização de e-mail, validação do cadastro, `safeNext`, textos
  das mensagens de cadastro (`ACCOUNT_TEXT`).
- `src/http/session.ts` (http) — constantes do cookie, token, persistência de sessão e de conta
  (`users`/`sessions` via drizzle), hook `registerSession` que preenche `req.currentUser`, `setSessionCookie`,
  `clearSessionCookie`.
- `src/http/guards.ts` (http) — `requireUser`, `requireParticipant`, `requireOrganizer`, `loginRedirect`.
- `src/http/routes/auth.ts` (rotas) — `GET/POST /cadastro`, `GET/POST /entrar`, `POST /sair`.
- `src/http/routes/organizer.ts` (rotas) — plugin da área de organizador com `requireOrganizer` no nível do
  plugin e `GET /organizador` ("Meus eventos", vazio). A F04 acrescenta rotas dentro deste plugin.
- Testes: `tests/unit/account.test.ts`, `tests/unit/layout-nav.test.ts`, `tests/integration/session.test.ts`,
  `tests/integration/auth.test.ts`, `tests/integration/guards.test.ts`.

Arquivos alterados:
- `src/http/app.ts` — `registerSession(app, db)` antes das rotas; registro de `authRoutes` e
  `organizerRoutes`; `env` passa a ser usado (custo do scrypt no cadastro).
- `src/http/layout.ts` — `navFor(user)`; quando `nav` não é passado, o layout renderiza a navegação do papel.
- `src/http/routes/storefront.ts` — uma linha: passa `user: req.currentUser` ao layout (a página `/` passa a
  mostrar a navegação do papel; a F05 substitui o arquivo e mantém a passagem).

Arquivos que a F02 **não** toca (wave 2 paralela com a F03): `src/db/**`, `src/sales/**`,
`src/domain/messages.ts`, `src/cli/**`, `scripts/**`, `docker-compose.yml`, `README.md`.

Dependências novas: nenhuma (`@fastify/cookie`, `@fastify/formbody`, `zod` e `node:crypto` já estão no projeto).

## 3. Decisões técnicas

| Decisão | Escolha | Por quê | Alternativa descartada |
|---|---|---|---|
| Token de sessão | 32 bytes de `crypto.randomBytes`, em base64url (43 caracteres), no cookie; no banco só `sessions.id = sha256Hex(token)` | Arquitetura 4.6; vazamento do banco não dá sessão válida | Guardar o token puro (quem lê o banco vira qualquer usuário) |
| Cookie | `catraca_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=604800`, sem `Secure`, não assinado | Arquitetura 4.6; o token aleatório já é o segredo, e assinar exigiria um segredo de configuração (AC-F01-06 pede subir sem segredo) | Cookie assinado com `COOKIE_SECRET` |
| Validade | 7 dias fixos a partir do login (`expires_at = now() + interval '7 days'`, relógio do banco); sem renovação deslizante | Mais simples; o brief não pede renovação | Renovar a cada requisição (escrita por request) |
| Sessão expirada ou desconhecida | Tratada como visitante; a linha expirada não é apagada na leitura | Leitura sem escrita; limpeza de expiradas fica fora de escopo | Apagar na leitura (escrita em GET) |
| Onde fica o SQL de contas | `src/http/session.ts`, com drizzle (sem SQL cru nas rotas) | A arquitetura (seção 2) põe `session` em `http/` e a regra de lint proíbe SQL só em `http/routes/`; a F02 não deve criar camada nova em paralelo com a F03 | Módulo `src/accounts/` (camada não prevista na arquitetura) |
| Papel no cadastro | O handler monta o registro só com `name`, `email` e `password` validados; `role` é a constante `'participant'` | Arquitetura 4.6; AC-F02-05 | Ler `role` e recusar se não for `participant` (ainda confia no campo) |
| E-mail | `trim` + minúsculas antes de validar, gravar e logar; formato `local@domínio.tld` (validação `z.email()` do zod 4: exige ponto no domínio e TLD com 2+ letras) | A coluna tem `CHECK (email = lower(email))`; evita conta duplicada por maiúsculas | Comparar com `lower()` na consulta e gravar como veio (quebra o CHECK) |
| E-mail repetido | Detectado pela violação de `UNIQUE` (`23505`) no `INSERT`, não por "consultar antes" | Seguro sob cadastro simultâneo com o mesmo e-mail | `SELECT` seguido de `INSERT` (corrida) |
| Senha | Mínimo 8 caracteres (contados em code points, sem `trim`), máximo 200; `hashPassword(plain, env.SCRYPT_N)` da F01 | AC-F02-02; o máximo evita corpo gigante no scrypt | Regras de complexidade (o PRD não pede) |
| Nome | `trim`, 1 a 100 caracteres | Campo obrigatório do brief ("nome, e-mail e senha") | Sem limite |
| Erros de cadastro | `422`, formulário de novo com todas as mensagens aplicáveis, nome e e-mail preenchidos, senha nunca devolvida | O usuário corrige tudo de uma vez; status distinto de sucesso facilita teste | `200` com erro (ambíguo para o avaliador) |
| Login inválido | `401`, sempre `E-mail ou senha inválidos` (texto do PRD, `TEXT.invalidLogin`), mesmo HTML para e-mail inexistente, senha errada ou campo vazio; para e-mail inexistente roda `verifyPassword` contra um hash fictício | AC-F02-03 ("sem dizer qual errou"), inclusive pelo tempo de resposta | Mensagens diferentes por caso |
| Destino depois de entrar | `next` seguro, se houver; senão organizador → `/organizador`, participante → `/` | Organizador quase sempre quer a área dele | Sempre `/` |
| `next` seguro | `safeNext`: aceita só caminho que começa com `/`, não com `//` nem `/\`, sem caracteres de controle, até 512 caracteres; qualquer outro valor é ignorado (vale o destino padrão) | Evita redirecionamento aberto | Aceitar URL absoluta do mesmo host (parsing de host frágil) |
| `next` no redirecionamento do guard | GET: `req.url` (caminho + query) com `encodeURIComponent` → `/entrar?next=%2Forganizador`; outros métodos: caminho do `Referer` se for do mesmo host, senão `/entrar` sem `next` | Depois do login, um GET de volta para uma rota só-POST daria 404 | Usar `req.url` também em POST |
| Redirecionamentos | `302` com `Location` relativo (`/`, `/organizador`, `/entrar?next=…`) | Arquitetura 4.6 fixa `302` no guard; mesma escolha no POST dos formulários por consistência | `303 See Other` |
| Logout | Só `POST /sair` (botão num formulário da navegação); apaga a linha da sessão e o cookie; `302` para `/`; sem sessão também responde `302 /` | Logout por GET pode ser disparado por link ou pré-carregamento | `GET /sair` |
| Login/cadastro com sessão já aberta | Apaga a sessão antiga (se o cookie apontar para uma) e cria a nova | Não deixa sessão órfã no mesmo navegador | Recusar ou redirecionar quem já está logado |
| Organizador em rota de participante | `requireParticipant` responde `403` com `Acesso restrito a participantes` | Simetria com `requireOrganizer`; compra é do participante (brief) | Deixar organizador comprar |
| Escopo do `requireOrganizer` | Hook `preHandler` no plugin `organizerRoutes` (prefixo implícito nas rotas `/organizador…`) | Toda rota que a F04 registrar dentro do plugin herda o guard; não depende de lembrar o guard rota a rota | Guard declarado em cada rota |
| Navegação | Calculada pelo layout a partir de `user`; quem renderiza página passa `user: req.currentUser` | Um ponto só define o que cada papel vê | Cada rota montar a própria navegação |
| Textos de cadastro | Constantes em `src/domain/account.ts` (`ACCOUNT_TEXT`), não em `messages.ts` | Não são textos do brief e `messages.ts` é compartilhado com a F03 na mesma wave | Acrescentar em `messages.ts` (conflito de merge provável) |

## 4. Componentes

`src/domain/account.ts` (puro, sem I/O):
- `ACCOUNT_TEXT = { nameRequired: 'Informe o nome', invalidEmail: 'E-mail inválido', shortPassword: 'A senha precisa ter pelo menos 8 caracteres', longPassword: 'A senha pode ter no máximo 200 caracteres', emailTaken: 'E-mail já cadastrado' }`.
- `normalizeEmail(raw: unknown): string` — `String(raw ?? '')`, `trim`, minúsculas (não-string vira `''`).
- `validateSignup(body: unknown): { ok: true; value: { name; email; password } } | { ok: false; errors: string[]; values: { name; email } }`
  — lê só `name`, `email`, `password` (ignora qualquer outra chave); erros na ordem nome, e-mail, senha.
- `safeNext(raw: unknown): string | null` — regra da seção 3.
- `defaultDestination(role): '/organizador' | '/'`.

`src/http/session.ts`:
- `SESSION_COOKIE = 'catraca_session'`, `SESSION_TTL_SECONDS = 604800`.
- `type CurrentUser = { id: string; name: string; email: string; role: 'participant' | 'organizer' }`;
  augmentation `declare module 'fastify' { interface FastifyRequest { currentUser: CurrentUser | null } }`.
- `newSessionToken(): string` — 32 bytes base64url.
- `createSession(db, userId): Promise<string>` — insere `{ id: sha256Hex(token), userId, expiresAt: now()+7d }`, devolve o token.
- `findSessionUser(db, token): Promise<CurrentUser | null>` — join `sessions`×`users` por `sessions.id = sha256Hex(token) AND expires_at > now()`.
- `deleteSession(db, token): Promise<void>` — `DELETE FROM sessions WHERE id = sha256Hex(token)`.
- `findUserForLogin(db, email): Promise<(CurrentUser & { passwordHash: string }) | null>`.
- `createParticipant(db, { name, email, passwordHash }): Promise<{ ok: true; user: CurrentUser } | { ok: false; reason: 'email_taken' }>` — `role: 'participant'` fixo; `23505` → `email_taken`.
- `registerSession(app, db): void` — `decorateRequest('currentUser', null)` e hook `onRequest` no escopo raiz
  (chamado direto em `buildApp`, não como plugin encapsulado); só consulta o banco quando o cookie existe.
- `setSessionCookie(reply, token)`, `clearSessionCookie(reply)`.

`src/http/guards.ts` (assinatura de `preHandler` async do Fastify; quando bloqueia, envia a resposta e devolve `reply`):
- `loginRedirect(req, reply)` — `302` para `/entrar?next=…` conforme a seção 3.
- `requireUser` — visitante → `loginRedirect`.
- `requireOrganizer` — visitante → `loginRedirect`; participante → `403`, página com `<h1>Acesso restrito a organizadores</h1>` (`TEXT.organizerOnly`), navegação do participante, nenhum dado de evento.
- `requireParticipant` — visitante → `loginRedirect`; organizador → `403` `Acesso restrito a participantes`.

`src/http/layout.ts`:
- `navFor(user: LayoutUser): SafeHtml` e `layout({ title, body, user, nav? })` (sem `nav`, usa `navFor(user)`).

`src/http/routes/auth.ts`: `authRoutes(app, { db, env })`. `src/http/routes/organizer.ts`: `organizerRoutes(app, { db })`.

## 5. Contratos de borda

Todas as páginas HTML usam `sendHtml` (`Content-Type: text/html; charset=utf-8`, `Cache-Control: no-store`).

Navegação (dentro do único `<nav>` do layout):
- Visitante: `<a href="/entrar">Entrar</a>` e `<a href="/cadastro">Criar conta</a>`.
- Participante: nome do usuário (escapado), `<a href="/meus-ingressos">Meus ingressos</a>` (a rota chega com a
  F05) e `<form method="post" action="/sair"><button type="submit">Sair</button></form>`. Sem `/organizador`,
  `/entrar` nem `/cadastro`.
- Organizador: nome, `<a href="/organizador">Meus eventos</a>` e o mesmo formulário de `Sair`. Sem
  `/meus-ingressos`, `/entrar` nem `/cadastro`.

| Método e caminho | Guard | Respostas |
|---|---|---|
| `GET /cadastro[?next=…]` | — | `200`; formulário `method="post" action="/cadastro"` com `name="name"`, `name="email"`, `name="password"` (`type="password"`), `<input type="hidden" name="next" value="…">` só com `next` seguro; botão `Criar conta` |
| `POST /cadastro` | — | válido: cria `participant`, cria sessão, `Set-Cookie: catraca_session=…`, `302` `Location` = `next` seguro ou `/`. Inválido: `422`, formulário com cada mensagem de `ACCOUNT_TEXT` aplicável em `<p class="erro">`, `value` de nome e e-mail preservados, senha ausente do HTML, sem `Set-Cookie` de sessão, nenhuma linha criada. E-mail repetido (após normalizar): `422` `E-mail já cadastrado`. Campos extras (`role`, `papel`…) ignorados; corpo JSON é tratado igual ao formulário |
| `GET /entrar[?next=…]` | — | `200`; formulário `method="post" action="/entrar"` com `name="email"`, `name="password"`, hidden `next` (só seguro); botão `Entrar`; link `Criar conta` para `/cadastro` (com o mesmo `next`, codificado) |
| `POST /entrar` | — | credenciais corretas: sessão nova, `Set-Cookie`, `302` `Location` = `next` seguro ou destino padrão do papel. Erradas, inexistentes ou vazias: `401`, formulário com `<p class="erro">E-mail ou senha inválidos</p>`, e-mail digitado preservado, sem `Set-Cookie` de sessão |
| `POST /sair` | — | apaga a sessão do cookie (se houver), `Set-Cookie: catraca_session=; …` expirado, `302` `Location: /` |
| `GET /organizador` | `requireOrganizer` | organizador: `200`, `<h1>Meus eventos</h1>` e `Nenhum evento por aqui ainda.`; participante: `403` `Acesso restrito a organizadores`; visitante (sem cookie, cookie desconhecido ou sessão expirada): `302` `Location: /entrar?next=%2Forganizador` (com query, ela vai junto: `?x=1` → `next=%2Forganizador%3Fx%3D1`) |

Comandos de CLI/fixture: nenhum novo.

O contrato confere o efeito, não o código exato: sucesso = qualquer `3xx` com `Location` e cookie de sessão; rejeição = `4xx` ou `200` sem cookie de sessão, sem linha nova e com mensagem. Os status acima (`302`, `422`, `401`) são a escolha da implementação; só o `302` do guard de visitante e o `403` do participante em `/organizador` são exigidos literalmente. Os nomes dos arquivos de teste da seção 7 aparecem na saída do gate e o contrato (`GATE-F02-01`) procura por eles (`guard`, `auth`/`session`, `account`).

## 6. Dados

- Tabelas: `users(id, name, email, password_hash, role, created_at)` e `sessions(id, user_id, expires_at,
  created_at)`, ambas da F01, sem alteração.
- Consultas:
  - Sessão: `SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $hash AND s.expires_at > now()`.
  - Cadastro: `INSERT INTO users (id, name, email, password_hash, role) VALUES ($id, $name, $email, $hash, 'participant')` — `role` literal no código, nunca vindo do corpo.
  - Login: `SELECT id, name, email, role, password_hash FROM users WHERE email = $normalizado`.
  - Logout: `DELETE FROM sessions WHERE id = $hash`.
- Invariantes da feature:
  - S1: nenhuma conta com `role = 'organizer'` nasce fora da seed (contagem de organizadores é sempre 2).
  - S2: nenhum token em texto puro no banco; `sessions.id` é sempre um sha256 hex de 64 caracteres.
  - S3: `users.email` sempre minúsculo (garantido pelo CHECK da F01 e pela normalização).

## 7. Testes

- Unitários:
  - `account.test.ts`: `normalizeEmail` (espaços, maiúsculas, não-string); `validateSignup` (válido com senha de
    exatamente 8; 7 caracteres; vazia; 201 caracteres; nome vazio/só espaços; e-mails `ana`, `ana@`,
    `ana exemplo@x.test`, `@exemplo.test`, `ana@@x.test`, `ana@exemplo` (sem ponto no domínio); chave `role` presente não muda o resultado nem aparece em `value`);
    `safeNext` (`/organizador`, `/?x=1` aceitos; `//exemplo.com`, `/\exemplo.com`, `https://exemplo.com`,
    `javascript:alert(1)`, `organizador`, vazio, com `\n`, 513 caracteres recusados); `defaultDestination`.
  - `layout-nav.test.ts`: `navFor` para visitante, participante e organizador (links presentes e ausentes da
    seção 5; nome com `<script>` sai escapado).
- Integração (Postgres real, `inject()`):
  - `session.test.ts`: `createSession` grava sha256 e expiração de 7 dias (± 1 min); `findSessionUser` devolve
    o usuário, `null` para token desconhecido, para o hash usado como token e para sessão expirada;
    `deleteSession`.
  - `auth.test.ts`: cadastro válido (302, cookie com os atributos, `role = participant`, hash `scrypt$`);
    e-mail repetido com maiúsculas e espaços (422, contagem igual); cada erro de validação (422, mensagem,
    nada gravado, senha fora do HTML); `role=organizer` no formulário e no JSON ignorado; cadastro simultâneo
    de 5 requisições com o mesmo e-mail cria exatamente 1 conta (as outras 422); login das três contas da seed
    com destino por papel; `next` seguro e inseguro; login inválido (401, mesma mensagem, corpos iguais tirando
    o e-mail ecoado, sem cookie); logout (linha apagada, cookie expirado, token antigo vira visitante); login
    com sessão aberta apaga a anterior.
  - `guards.test.ts`: `/organizador` para visitante (302 com `next` codificado, inclusive com query), cookie
    desconhecido, sessão expirada, participante (403, sem `Meus eventos`), organizador (200); rota de teste
    registrada no app de teste com `requireParticipant` e `requireUser` (organizador → 403 `Acesso restrito a
    participantes`); POST de visitante com `Referer` do mesmo host → `next` = caminho do `Referer`, sem
    `Referer` → `/entrar`.
- Concorrência: só o cenário de cadastro simultâneo acima (dentro da suíte de integração).
- Regressão das features consumidas: `tests/integration/http.test.ts` (health, `/` com layout),
  `migrate-seed.test.ts` (seed repetida) e as suítes da F01 continuam verdes; as contas da seed entram pelo
  login depois de rodar `runSeed` duas vezes (teste em `auth.test.ts`).
