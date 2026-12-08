# Plano: F02 Contas e sessão

> Wave 2, em paralelo com a F03. Arquivos de produção tocados: `src/domain/account.ts` (novo),
> `src/http/session.ts`, `src/http/guards.ts`, `src/http/routes/auth.ts`, `src/http/routes/organizer.ts` (novos),
> `src/http/layout.ts`, `src/http/app.ts`, `src/http/routes/storefront.ts` (uma linha). Nada em `src/db/`,
> `src/sales/`, `src/domain/messages.ts`, `scripts/` nem migrations. Conflito esperado com a F03 só no registro
> de rotas em `src/http/app.ts` (resolver com `git merge main`, mantendo as duas linhas).

## Etapa 1 — Regras de conta no domínio
- Arquivos: `src/domain/account.ts` (`ACCOUNT_TEXT`, `normalizeEmail`, `validateSignup`, `safeNext`,
  `defaultDestination`).
- Testes: `tests/unit/account.test.ts` (casos da spec, seção 7).
- Pronto quando: `npm run gates` verde; `validateSignup` ignora `role` e aceita senha de exatamente 8
  caracteres; `safeNext` recusa `//exemplo.com` e `https://exemplo.com`.
- Commit: `feat(F02): regras de cadastro e next seguro no domínio`

## Etapa 2 — Sessão por cookie e currentUser
- Arquivos: `src/http/session.ts` (token, `createSession`, `findSessionUser`, `deleteSession`,
  `findUserForLogin`, `createParticipant`, `registerSession`, `setSessionCookie`, `clearSessionCookie`,
  augmentation de `FastifyRequest`); `src/http/app.ts` (chama `registerSession(app, db)` antes das rotas).
- Testes: `tests/integration/session.test.ts` (sha256 no banco, 7 dias, token desconhecido, hash como token,
  expirada, delete); `http.test.ts` continua verde.
- Pronto quando: `npm run gates` verde; uma requisição sem cookie não consulta `sessions` (teste com contagem
  de queries ou espião no `db`, à escolha do implementador).
- Commit: `feat(F02): sessão por cookie com sha256 do token e currentUser`

## Etapa 3 — Guards, navegação e entrada da área de organizador
- Arquivos: `src/http/guards.ts`; `src/http/layout.ts` (`navFor`, navegação padrão por papel);
  `src/http/routes/organizer.ts` (plugin com `preHandler: requireOrganizer`, `GET /organizador` "Meus eventos"
  vazio); `src/http/routes/storefront.ts` (passa `user: req.currentUser`); `src/http/app.ts` (registra
  `organizerRoutes`).
- Testes: `tests/unit/layout-nav.test.ts`; `tests/integration/guards.test.ts` (sessões criadas direto com
  `createSession` sobre usuários da seed, sem depender das rotas de login).
- Pronto quando: `npm run gates` verde; `/organizador` responde 302/403/200 para visitante/participante/
  organizador; `/` mostra a navegação do papel.
- Commit: `feat(F02): guards, navegação por papel e entrada /organizador`

## Etapa 4 — Cadastro, login e logout
- Arquivos: `src/http/routes/auth.ts` (`GET/POST /cadastro`, `GET/POST /entrar`, `POST /sair`, hash fictício
  para e-mail inexistente); `src/http/app.ts` (registra `authRoutes` com `{ db, env }`).
- Testes: `tests/integration/auth.test.ts` (todos os cenários da spec, seção 7, inclusive cadastro simultâneo
  com o mesmo e-mail e login das contas da seed depois de `runSeed` duas vezes).
- Pronto quando: `npm run gates` verde; cadastro com `role=organizer` cria `participant`; login inválido
  responde `401` com `E-mail ou senha inválidos`; token antigo não autentica depois do logout.
- Commit: `feat(F02): cadastro de participante, login e logout`

## Etapa 5 — Autochecagem do contrato
- `npm run up`; exercitar cada item de `docs/F02-contas/contract.md` como o avaliador faria (env.sh, helpers
  `req`/`hdr`/`tok`/`sha`/`navx`, cookie jars fora do repositório, `curl --max-time 10`), inclusive
  `E2E-SEED-01` (`npm run down` + `npm run up` + `npm run seed`); anotar o resultado por item em
  `.runs/F02/impl-report.md`; `npm run down`.
- Commit: só se algo mudou (`fix(F02): ...`).
