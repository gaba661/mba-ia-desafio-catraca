# Catraca

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construída em modo agente: PRD, specs, contratos, implementação por agentes e avaliação independente por feature.

## Como rodar

*(preenchido ao longo das waves)*

- Pré-requisitos: Linux ou macOS, Docker com Compose, Git e Node.js LTS (≥ 22). Nada além disso no host; o resto roda em container.
- Subir: `npm run up` · Derrubar: `npm run down` · Gates: `npm run gates` (implementados pela F01).

## Endereços

*(preenchido ao longo das waves)*

- `$WEB` = `http://localhost:4300` (produto)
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
