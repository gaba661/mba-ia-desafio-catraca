# Catraca

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups): o organizador cria e publica o evento, o participante compra na vitrine, parceiros compram pela API e a portaria faz o check-in pelo código.
Construída em modo agente: PRD, spec, plano e contrato por feature, implementação por agentes, avaliação independente e integração por PR.

## Como rodar

**Pré-requisitos**

- Linux ou macOS
- Docker com Compose v2
- Git
- Node.js LTS ≥ 22 (só para os scripts `.mjs` do harness, que usam apenas a stdlib)

Nada de `npm install` no host: dependências, build e testes rodam em container.

**Comandos**

| Comando | O que faz |
|---|---|
| `npm run up` | Constrói a imagem, sobe banco e app, aplica a migration e a seed, espera o `/health` e imprime `WEB=`, `API=`, `PROJECT=`, `KEY=` e as contas. A primeira subida constrói a imagem e demora mais; as seguintes levam segundos. Rodar de novo com o ambiente de pé é inofensivo. |
| `npm run down` | Remove containers, volume e rede do produto e do projeto de gates; confere que nenhum container sobrou e que a porta parou de responder. O banco volta zerado na próxima subida. |
| `npm run gates` | `check-artifacts` no host; depois, em container próprio (`<projeto>-gates`) com Postgres descartável em `tmpfs`: lint (`eslint --max-warnings=0`), typecheck (`tsc --noEmit`) e as suítes `unit`, `integration` (Postgres real) e `concurrency` (rajada 30 × 20 rodadas e testes mistos). Para no primeiro erro e derruba o projeto de gates sempre. Um só: `npm run gates -- --only unit`. |

- Porta 4300 ocupada: `CATRACA_PORT=4310 npm run up` (opcional; nenhuma variável é obrigatória, o `.env.example` mostra os ajustes).

**Extras**

| Comando | O que faz |
|---|---|
| `npm run seed` | Reaplica a seed (idempotente: restaura nome, papel e senha das contas e recria a chave de parceiro se apagada). |
| `npm run -s fixture -- event --capacity 5 --price-cents 5000 --status published` | Cria um evento de teste e imprime o JSON. `cancel-event <id>` cancela. |
| `npm run flow` | Passos 2 a 16 do fluxo do avaliador por HTTP (formulários reais + API), com os atrasos reais (~4 min). Uma linha `PASSO nn: OK\|FALHOU` por passo. |
| `npm run burst` | Comando literal do passo 15 (30 compras simultâneas com `xargs -P 30`) em N eventos novos; confere `5 202` e `25 409`. |

**Gateway em modo simulado**

O produto sobe sem chave de pagamento nem segredo externo. O gateway é simulado pelo final do cartão (16 dígitos):

| Final do cartão | Resultado | Atraso do brief | Atraso usado |
|---|---|---|---|
| `0001` | aprovado | 2 a 5 s | 2,0 a 3,5 s |
| `0002` | recusado | 2 a 5 s | 2,0 a 3,5 s |
| `0003` | aprovado | 30 a 40 s | 31 a 37 s |
| `0004` | recusado | 30 a 40 s | 31 a 37 s |
| outro | recusado | 2 a 5 s | 2,0 a 3,5 s |

- Atraso sorteado (uniforme) dentro da faixa do brief, com folga para "confirmado em até 5 s", "pendente antes de 30 s" e "resolvido aos 45 s".
- `GATEWAY_DELAY_SCALE` (padrão `1`) só muda nos testes automatizados (0,01 nos gates); o modo padrão segue o brief.

## Endereços

Use o endereço impresso pelo `npm run up` (linhas `WEB=` e `API=`). Padrão do repositório:

- `$WEB` = `http://localhost:4300`
- `$API` = `http://localhost:4300` (API de parceiros em `/api/partner`)

Um único app (Fastify) serve as páginas e a API.

| Página / rota | Para quê |
|---|---|
| `/` | Vitrine: eventos publicados, com vagas ou `Ingressos esgotados` |
| `/eventos/:id` | Detalhe do evento e compra |
| `/cadastro`, `/entrar` | Criar conta de participante, login (logout por `POST /sair`) |
| `/meus-ingressos` | Ingressos do participante: status, código e valor pago |
| `/organizador` | Lista de eventos do organizador logado |
| `/organizador/eventos/novo` | Criar evento |
| `/organizador/eventos/:id` | Gestão do evento: editar, publicar, cancelar, painel e check-in |
| `/health` | `{"status":"ok"}` |
| `GET /api/partner/events` | Eventos publicados com `availableSeats` e `priceCents` |
| `POST /api/partner/events/:id/purchases` | Compra (`202` com `pending`) |
| `GET /api/partner/tickets/:id` | Status do ingresso |

## Credenciais

Contas criadas pela seed:

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.test` | `organizador-a-123` |
| Organizador B | `org.b@catraca.test` | `organizador-b-123` |
| Participante | `participante@catraca.test` | `participante-123` |

Chave de parceiro (`X-Api-Key`): `pk_catraca_demo_7f3a9c2e51d84b06`

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| PRD (brief transcrito, features, grafo, waves, critérios de aceite) | [`docs/prd.md`](docs/prd.md) |
| Arquitetura, modelo de dados e decisões técnicas | [`docs/arquitetura.md`](docs/arquitetura.md) |
| Estado do projeto (status, ciclos, último relatório, PR de cada feature) | [`docs/state.json`](docs/state.json) (alterado só por `npm run state`, só na `main`) |
| Guia dos agentes | [`AGENTS.md`](AGENTS.md) (o [`CLAUDE.md`](CLAUDE.md) só contém `@AGENTS.md`) |
| Skills dos agentes | [`.claude/skills/`](.claude/skills/): `spec-writer`, `implement-feature`, `evaluator`, `fix-runner` |
| Scripts do harness | [`scripts/`](scripts/): `up`, `down`, `gates`, `seed`, `fixture`, `check-artifacts`, `state`, `evaluate`, `cycle`, `worktree`, `flow`, `burst` |
| Hooks de git | [`.githooks/`](.githooks/): `pre-commit` (relatório imutável), `commit-msg` (sem atribuição) |

**Features**

Cada pasta tem `spec.md`, `plan.md`, `contract.md`, os relatórios `eval-report-<ts>.md` e as evidências `eval-evidence-<ts>/`.

| Feature | Pasta | Spec | Plano | Contrato | Relatórios | Mais recente |
|---|---|---|---|---|---|---|
| F01 Fundação e harness | [`docs/F01-fundacao/`](docs/F01-fundacao/) | [spec](docs/F01-fundacao/spec.md) | [plano](docs/F01-fundacao/plan.md) | [contrato](docs/F01-fundacao/contract.md) | 1 | [`eval-report-2026-12-08T11-23-41Z.md`](docs/F01-fundacao/eval-report-2026-12-08T11-23-41Z.md) |
| F02 Contas e sessão | [`docs/F02-contas/`](docs/F02-contas/) | [spec](docs/F02-contas/spec.md) | [plano](docs/F02-contas/plan.md) | [contrato](docs/F02-contas/contract.md) | 1 | [`eval-report-2026-12-08T12-00-22Z.md`](docs/F02-contas/eval-report-2026-12-08T12-00-22Z.md) |
| F03 Motor de vendas e API de parceiros | [`docs/F03-vendas-api/`](docs/F03-vendas-api/) | [spec](docs/F03-vendas-api/spec.md) | [plano](docs/F03-vendas-api/plan.md) | [contrato](docs/F03-vendas-api/contract.md) | 2 (a 2ª reavalia já integrada com a F02) | [`eval-report-2026-12-08T15-28-23Z.md`](docs/F03-vendas-api/eval-report-2026-12-08T15-28-23Z.md) |
| F04 Eventos do organizador e painel | [`docs/F04-eventos-painel/`](docs/F04-eventos-painel/) | [spec](docs/F04-eventos-painel/spec.md) | [plano](docs/F04-eventos-painel/plan.md) | [contrato](docs/F04-eventos-painel/contract.md) | 1 | [`eval-report-2026-12-08T16-03-44Z.md`](docs/F04-eventos-painel/eval-report-2026-12-08T16-03-44Z.md) |
| F05 Vitrine e Meus ingressos | [`docs/F05-vitrine/`](docs/F05-vitrine/) | [spec](docs/F05-vitrine/spec.md) | [plano](docs/F05-vitrine/plan.md) | [contrato](docs/F05-vitrine/contract.md) | 2 (a 2ª reavalia já integrada com a F06) | [`eval-report-2026-12-08T17-11-16Z.md`](docs/F05-vitrine/eval-report-2026-12-08T17-11-16Z.md) |
| F06 Check-in | [`docs/F06-checkin/`](docs/F06-checkin/) | [spec](docs/F06-checkin/spec.md) | [plano](docs/F06-checkin/plan.md) | [contrato](docs/F06-checkin/contract.md) | 1 | [`eval-report-2026-12-08T16-59-10Z.md`](docs/F06-checkin/eval-report-2026-12-08T16-59-10Z.md) |

- Relatório nunca alterado = um único commit: `git log --format="%h %ad" --date=iso -- <relatório>`.

**Grafo e waves** (detalhe em [`docs/prd.md`](docs/prd.md), seção 5)

```mermaid
graph LR
  F01[F01 Fundação] --> F02[F02 Contas]
  F01 --> F03[F03 Vendas e API]
  F02 --> F04[F04 Eventos e painel]
  F03 --> F04
  F02 --> F05[F05 Vitrine]
  F03 --> F05
  F04 --> F05
  F03 --> F06[F06 Check-in]
  F04 --> F06
```

| Wave | Features | Modo |
|---|---|---|
| 1 | F01 | sozinha (fundação: schema completo, harness, seed) |
| 2 | F02 ‖ F03 | **paralela**, uma worktree por feature |
| 3 | F04 | sozinha |
| 4 | F05 ‖ F06 | **paralela**, uma worktree por feature |

**PRs**

| PR | Feature | Wave | Merge |
|---|---|---|---|
| [#1](https://github.com/gaba661/mba-ia-desafio-catraca/pull/1) | F01 Fundação e harness | 1 | 2026-12-08 11:28Z |
| [#2](https://github.com/gaba661/mba-ia-desafio-catraca/pull/2) | F02 Contas e sessão | **2 (paralela)** | 2026-12-08 12:13Z |
| [#3](https://github.com/gaba661/mba-ia-desafio-catraca/pull/3) | F03 Motor de vendas e API de parceiros | **2 (paralela)** | 2026-12-08 15:36Z |
| [#4](https://github.com/gaba661/mba-ia-desafio-catraca/pull/4) | F04 Eventos do organizador e painel | 3 | 2026-12-08 16:12Z |
| [#5](https://github.com/gaba661/mba-ia-desafio-catraca/pull/5) | F06 Check-in | **4 (paralela)** | 2026-12-08 17:10Z |
| [#6](https://github.com/gaba661/mba-ia-desafio-catraca/pull/6) | F05 Vitrine e Meus ingressos | **4 (paralela)** | 2026-12-08 17:17Z |
| [#7](https://github.com/gaba661/mba-ia-desafio-catraca/pull/7) | Ferramentas da validação final (`flow`, `burst`) | — | 2026-12-08 17:11Z |

Sobreposição das waves paralelas (datas de commit em UTC, tiradas de `gh pr view N --json commits`):

| Wave | PR | Primeiro commit | Último commit |
|---|---|---|---|
| 2 | #2 F02 | 2026-12-08 11:53:19Z | 2026-12-08 12:03:22Z |
| 2 | #3 F03 | 2026-12-08 11:53:21Z | 2026-12-08 15:35:42Z |
| 4 | #5 F06 | 2026-12-08 16:51:09Z | 2026-12-08 17:03:37Z |
| 4 | #6 F05 | 2026-12-08 16:53:25Z | 2026-12-08 17:17:26Z |

- Wave 2: as duas implementações correram ao mesmo tempo (11:53 a 12:03, commits intercalados). Depois do merge da F02, a F03 recebeu `git merge main` (commit `46c75ec`) e foi **reavaliada já integrada** antes do próprio merge.
- Wave 4: F06 e F05 correram ao mesmo tempo (16:51 a 17:10). Depois do merge da F06, a F05 recebeu `git merge main` (sem conflito, graças ao ponto de extensão `checkin-section.ts` deixado pela F04) e foi **reavaliada já integrada** (commit `896e79e`) antes do próprio merge.
- Conflito real de merge: na wave 2, em `src/http/app.ts` (registro de rotas da F02 e do plugin da API da F03), resolvido por um corretor em sessão nova (skill `fix-runner`, modo B), com gates verdes antes do commit de merge.

## Decisões

### Stack e por quê

| Peça | Escolha | Por quê |
|---|---|---|
| HTTP | Fastify 5 | `inject()` para testes de integração; hook `onRequest` simples para a `X-Api-Key` antes do corpo. |
| UI | HTML renderizado no servidor (template tag própria com escape), sem JavaScript no cliente | Toda página consulta o banco a cada requisição (`Cache-Control: no-store`): recarregar mostra o estado atual. Sem build de front nem hidratação. |
| Banco | PostgreSQL 18 (`postgres:18-alpine`) | Transações, UPDATE condicional, CHECK e `FOR UPDATE SKIP LOCKED`: as regras de lotação e do gateway ficam no banco. |
| Acesso a dados | Drizzle ORM + `pg` | UPDATE condicional coluna × coluna tipado; migration em SQL aplicada na subida. |
| Validação | zod 4 | Corpo da API e formulários. |
| Runtime | Node 24 no container (`node:24-slim`); TypeScript 5.9 | No host só rodam scripts `.mjs` sem dependência (Node ≥ 22). |
| Descartado | **Next.js** | Página sem `cookies()` é prerenderizada e congela a vitrine; build standalone lento e mais fontes de erro. Design não é avaliado e "recarregar a página basta". |

- Versões exatas no `package.json` e `package-lock.json` commitado.

### R07: lotação sob concorrência

- **Uma única função de compra** (`src/sales/purchase.ts`) para vitrine e API, numa transação READ COMMITTED.
- **UPDATE condicional atômico** em `events.occupied`:
  `UPDATE events SET occupied = occupied + 1 WHERE id = $1 AND status = 'published' AND occupied < capacity RETURNING price_cents`.
  Compras simultâneas viram fila na linha do evento; quem espera reavalia o `WHERE` na versão nova e exatamente `capacity` passam. Zero linhas → `404 event_not_available` ou `409 sold_out`.
- **CHECK** `occupied >= 0 AND occupied <= capacity` como segunda barreira: overbooking vira erro, nunca dado errado.
- **Ordem de travas:** toda mudança de status de ingresso trava primeiro a linha do evento (compra pelo próprio UPDATE; worker e cancelamento por `SELECT … FOR UPDATE`) e é condicional ao status de origem. Nunca "ler, conferir e gravar".
- Recusa do gateway devolve a vaga (`occupied - 1`) na mesma transação que muda o ingresso.
- **Como foi provada:**
  - `tests/concurrency/burst.test.ts` no gate `concurrency`: app em porta efêmera, lotação 5, 30 `fetch` simultâneos na rota real, **20 rodadas**, cada uma exigindo 5×`202`, 25×`409` e `occupied = 5`.
  - `tests/concurrency/mixed.test.ts` e `capacity-edit.test.ts`: compras aprovadas e recusadas, edição de lotação e cancelamento no meio; invariantes (`occupied` = pendentes + confirmados; `0 ≤ occupied ≤ capacity`) conferidas no fim.
  - Rajada literal do passo 15 (`npm run burst`) repetida em eventos novos contra a `main`: **20 rodadas** num clone limpo do GitHub (duas baterias de 10, antes e depois de derrubar e subir de novo com imagem reconstruída sem cache), mais E4 e E5 do `npm run flow`; todas com exatamente `5 202` e `25 409`. Ver [`docs/validacao-final/`](docs/validacao-final/).

### Gateway assíncrono (R06, R08)

- **Pedido persistido na transação da compra:** a compra grava o ingresso `pending` e uma linha em `gateway_requests` com `outcome` e `respond_at = now() + atraso`, e responde na hora (`202` na API, redirecionamento na vitrine). O número do cartão nunca é gravado.
- **Worker no processo do app** (`src/sales/gateway-worker.ts`), laço a cada 250 ms: reivindica um pedido vencido com `FOR UPDATE SKIP LOCKED`, trava o evento, muda o ingresso só se ainda estiver `pending`, devolve a vaga na recusa e marca o pedido `delivered` com `applied`.
- **Atrasos dentro da tabela, com folga** (2,0–3,5 s e 31–37 s; ver Como rodar).
- **Reinício não perde resposta:** o pedido está no banco com `respond_at`; ao voltar, o worker entrega os vencidos. Relógio único: `now()` do banco. `SKIP LOCKED` permite mais de um processo.

### R11: cancelamento síncrono e resposta tardia ignorada

- `cancelEvent` (`src/sales/cancel.ts`) em uma transação: evento `published` → `cancelled` com `occupied = 0`; confirmados → `refunded`, pendentes → `cancelled`. Os ingressos mudam no instante do cancelamento, sem depender do worker.
- Resposta que chega depois: o worker exige `status = 'pending'`, nada muda e o pedido fica `applied = false`.
- Irreversível: edição e publicação exigem `status IN ('draft','published')` no `WHERE`, inclusive por POST direto.

### R03: preço gravado no ingresso

- O ingresso guarda `price_cents` do `RETURNING` da compra. Receita = soma dos `price_cents` dos confirmados, nunca confirmados × preço atual.
- Redução de lotação: UPDATE condicional com `occupied <= nova lotação`; senão "Lotação não pode ficar menor que as vagas ocupadas".

### R13: evento de outro organizador

- Toda consulta da área de organizador leva `organizer_id` da sessão. Evento de outro organizador (GET e POST) responde `404` "Evento não encontrado", **idêntico** ao de id inexistente, sem nenhum dado do evento.
- Participante em `/organizador/**` → `403` sem dados; visitante → redirecionado para `/entrar`.

### Avaliação isolada do implementador

- **Sessão nova:** `npm run evaluate -- Fxx` (`scripts/evaluate.mjs`) roda `claude -p` com a skill `evaluator`, sem contexto da implementação.
- **Modelo diferente:** Sonnet avalia (`claude-sonnet-5-5`), Opus implementa e corrige (`claude-opus-5-5`, em `scripts/cycle.mjs`).
- **Sem acesso ao código:** settings do avaliador com `deny` de `Read(./src/**)`, `Read(./tests/**)`, `Read(./.runs/**)` e de `Edit`. Ele só exercita o produto de pé (HTTP, HTML, comandos) contra o `contract.md` e grava evidência bruta por item.
- **Relatório commitado pelo script, em commit próprio:** o avaliador escreve um rascunho; o script confere que nada fora do rascunho e das evidências mudou (senão descarta), que há um veredito por item do contrato e evidência para cada `APROVADO`, renomeia para `eval-report-<ts>.md` e commita só isso.
- **Proveniência tirada do JSON da execução**, não declarada pelo agente: data, commit avaliado, versão da ferramenta, modelo (`modelUsage`), sessão e veredito.
- **Relatório nunca alterado:** `pre-commit` recusa modificar, mover ou apagar `eval-report-*.md` e evidências; `.claude/settings.json` nega `Edit` neles; `check-artifacts` (no gate `artifacts`) exige um único commit por relatório. Nova avaliação = arquivo novo.

### Fluxo SDD e integração

| Etapa | Quem | Saída |
|---|---|---|
| Spec | `spec-writer` (subagente) | `spec.md`, `plan.md`, `contract.md` a partir do PRD e da arquitetura |
| Revisão do contrato | revisor adversarial (subagente novo, só PRD + contrato) | itens não verificáveis ou texto divergente do brief; contrato corrigido e commitado na `main` |
| Implementação | `implement-feature` (Opus, `claude -p`) | um commit por etapa do plano, `npm run gates` verde |
| Avaliação | `evaluator` (Sonnet, sessão nova) | `eval-report-<ts>.md` |
| Correção | `fix-runner` (Opus) | teste de regressão por item reprovado; volta para a avaliação (teto de 3) |

- `npm run cycle -- Fxx` encadeia implementar → gates → avaliar → corrigir.
- Integração por PR com **merge commit** (sem squash, rebase ou amend em branch com relatório); conflito se resolve com `git merge main`. A segunda feature de cada wave paralela é reavaliada já integrada.

## Validação final

Depois do último merge, a `main` foi validada a partir de um clone limpo do GitHub: `npm run flow` (passos 2 a 16) 15/15, passos 2 a 14 pela interface com playwright-cli por um avaliador independente 13/13, `npm run burst` 20/20 rodadas, gates verdes, `down` sem sobras e nova subida com a seed. Detalhes e evidências em [`docs/validacao-final/`](docs/validacao-final/README.md).

## Créditos

- O formato das skills (`spec-writer`, `implement-feature`, `evaluator`, `fix-runner`) e o fluxo SDD/harness (PRD → spec, plano e contrato → implementar → avaliar → corrigir) foram inspirados no curso "Desenvolvimento em modo agente" do MBA em Engenharia de Software com IA da Full Cycle.
- O texto das skills deste repositório foi reescrito para este projeto.
