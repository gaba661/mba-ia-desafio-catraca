# Catraca

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construída em modo agente: PRD, specs, contratos, implementação por agentes e avaliação independente por feature.

## Como rodar

- Pré-requisitos: Linux ou macOS, Docker com Compose v2, Git e Node.js LTS (≥ 22). Nada de `npm install` no host: dependências, build e testes rodam em container.
- Subir: `npm run up` — constrói a imagem, sobe banco e app, aplica a migration e a seed, espera o `/health` e imprime os endereços (`WEB=`, `API=`), o projeto compose (`PROJECT=`), a chave de parceiro (`KEY=`) e as contas. A primeira subida é mais lenta (build da imagem); as seguintes levam segundos. Rodar de novo com o ambiente de pé é inofensivo.
- Derrubar: `npm run down` — remove containers, volume e rede (o banco volta zerado na próxima subida) e confere que a porta parou de responder.
- Gates: `npm run gates` — `check-artifacts` no host e, em container próprio com Postgres descartável, lint, typecheck e as suítes unit, integration e concurrency. Um só: `npm run gates -- --only unit`.
- Seed de novo: `npm run seed` (idempotente: restaura nome, papel e senha das contas da seed).
- Fixtures para testes manuais: `npm run -s fixture -- event --capacity 5 --price-cents 5000 --status published` (imprime o JSON do evento) e `npm run -s fixture -- cancel-event <id>`.
- Porta ocupada: `CATRACA_PORT=4310 npm run up`. Nenhuma variável de ambiente, chave de pagamento ou segredo externo é necessário; o `.env.example` mostra os ajustes opcionais.

## Endereços

- Use sempre o endereço impresso pelo `npm run up` (linhas `WEB=` e `API=`); o padrão do repositório é a porta 4300.
- `$WEB` = `http://localhost:4300` (produto; `/health` responde `{"status":"ok"}`)
- `$API` = `http://localhost:4300` (API de parceiros em `/api/partner`)

## Credenciais

Contas criadas pela seed:

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.test` | `organizador-a-123` |
| Organizador B | `org.b@catraca.test` | `organizador-b-123` |
| Participante | `participante@catraca.test` | `participante-123` |

Chave de parceiro (`X-Api-Key`): `pk_catraca_demo_7f3a9c2e51d84b06`

## Mapa dos artefatos

*(preenchido ao longo das waves)*

- PRD: [`docs/prd.md`](docs/prd.md) · Arquitetura e decisões técnicas: [`docs/arquitetura.md`](docs/arquitetura.md)
- Estado do projeto: [`docs/state.json`](docs/state.json)
- Guia dos agentes: [`AGENTS.md`](AGENTS.md) (o `CLAUDE.md` aponta para ele)
- Pastas das features (spec, plano, contrato e relatórios): `docs/F01-fundacao/`, `docs/F02-contas/`, `docs/F03-vendas-api/`, `docs/F04-eventos-painel/`, `docs/F05-vitrine/`, `docs/F06-checkin/`
- Skills dos agentes: [`.claude/skills/`](.claude/skills/) · Scripts do harness: [`scripts/`](scripts/)
- PRs das waves paralelas: *(a preencher)*

## Decisões

*(preenchido ao longo das waves)*

- Stack e por quê; como R07 foi garantida sob concorrência; como a resposta assíncrona do gateway foi implementada; como a avaliação foi isolada do implementador.

## Créditos

O formato das skills (`spec-writer`, `implement-feature`, `evaluator`, `fix-runner`) e o fluxo SDD/harness (PRD → spec, plano e contrato → implementar → avaliar → corrigir) foram inspirados no curso "Desenvolvimento em modo agente" do MBA em Engenharia de Software com IA da Full Cycle. O texto das skills deste repositório foi escrito para este projeto.
